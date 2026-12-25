import { normalizeBarcode, isBarcodeMatch, barcodeMatchesQuery } from '@/utils/barcode'
import { computed, ref, type Ref } from 'vue'
import { supabase } from '@/lib/supabase'
import { invalidateCache } from '@/lib/globalCache'
import { useActiveBranch } from '@/composables/useActiveBranch'
import type { ClinicMedicine, RetailProduct } from '@/types/database'
import {
  opnameItemKey,
  type CatalogEntry,
  type ConflictMode,
  type OpnameItemType,
  type OpnameSessionRow,
  type ScopeType,
  type SessionItemDraft,
} from '@/types/opname'

export function useStockOpnameSession(options: {
  retailProducts: Ref<RetailProduct[]>
  clinicMedicines: Ref<ClinicMedicine[]>
  defaultOperator: Ref<string>
  onCatalogUpdated: () => void
  onDraftChanged: () => void
  onFinalized: (msg: string) => void
  onError: (msg: string) => void
  onClose: () => void
}) {
  const { activeBranchId, activeBranch } = useActiveBranch()

  const loading = ref(false)
  const creating = ref(false)
  const finalizing = ref(false)
  const savingRow = ref(false)
  const linkingBarcode = ref(false)
  const refreshingLive = ref(false)

  const session = ref<OpnameSessionRow | null>(null)
  const items = ref<SessionItemDraft[]>([])
  const liveStockMap = ref<Record<string, number>>({})
  const operatorName = ref('staff')

  const scanMode = ref<'increment' | 'manual'>('increment')
  const itemFilter = ref<'all' | 'diff' | 'match'>('all')
  const conflictMode = ref<ConflictMode>('apply_delta')

  const scanStatusMsg = ref<string | null>(null)
  const scanStatusType = ref<'success' | 'warning' | 'error' | null>(null)
  const unregisteredBarcode = ref<string | null>(null)

  let fetchSeq = 0

  const catalogEntries = computed<CatalogEntry[]>(() => {
    const retailList: CatalogEntry[] = options.retailProducts.value.map((p) => ({
      item_type: 'retail',
      id: p.id,
      name: p.name,
      sku: p.sku ?? null,
      barcode: (p as any).barcode ?? null,
      unit: p.unit,
      current_stock: Number(p.current_stock || 0),
    }))
    const medList: CatalogEntry[] = options.clinicMedicines.value.map((m) => ({
      item_type: 'medicine',
      id: m.id,
      name: m.name,
      sku: null,
      barcode: (m as any).barcode ?? null,
      unit: m.base_unit,
      current_stock: Number(m.current_stock || 0),
    }))
    return [...retailList, ...medList]
  })

  const scopedCatalog = computed(() => {
    const s = session.value?.scope ?? 'all'
    if (s === 'retail') return catalogEntries.value.filter((c) => c.item_type === 'retail')
    if (s === 'medicine') return catalogEntries.value.filter((c) => c.item_type === 'medicine')
    return catalogEntries.value
  })

  const getSearchSuggestions = (rawQuery: string) => {
    const q = rawQuery.toLowerCase().trim()
    if (!q) return []
    return scopedCatalog.value
      .filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          barcodeMatchesQuery(c.barcode, q) ||
          (c.sku ?? '').toLowerCase().includes(q)
      )
      .slice(0, 6)
  }

  const getLiveStock = (row: SessionItemDraft) => {
    const k = opnameItemKey(row.item_type, row.reference_id)
    const live = liveStockMap.value[k]
    return live !== undefined ? live : row.system_stock_at_start
  }

  const hasConflict = (row: SessionItemDraft) =>
    Number(getLiveStock(row)) !== Number(row.system_stock_at_start)

  const getProjectedTarget = (row: SessionItemDraft) => {
    const live = getLiveStock(row)
    if (!hasConflict(row)) return Math.max(0, Number(row.physical_stock || 0))
    if (conflictMode.value === 'overwrite') return Math.max(0, Number(row.physical_stock || 0))
    const delta = Number(row.physical_stock || 0) - Number(row.system_stock_at_start)
    return Math.max(0, Number((live + delta).toFixed(2)))
  }

  const getDiff = (row: SessionItemDraft) => {
    const live = getLiveStock(row)
    const target = getProjectedTarget(row)
    return Number((target - live).toFixed(2))
  }

  const conflictItems = computed(() => items.value.filter((row) => hasConflict(row)))
  const diffItems = computed(() => items.value.filter((row) => getDiff(row) !== 0))
  const missingReasonCount = computed(() => diffItems.value.filter((row) => !row.reason.trim()).length)

  const filteredItems = computed(() => {
    if (itemFilter.value === 'diff') return items.value.filter((r) => getDiff(r) !== 0)
    if (itemFilter.value === 'match') return items.value.filter((r) => getDiff(r) === 0)
    return items.value
  })

  const resetSessionState = () => {
    session.value = null
    items.value = []
    liveStockMap.value = {}
    operatorName.value = options.defaultOperator.value || 'staff'
    unregisteredBarcode.value = null
    scanStatusMsg.value = null
    scanStatusType.value = null
    itemFilter.value = 'all'
    conflictMode.value = 'apply_delta'
  }

  const refreshLiveStocks = async () => {
    const branch = activeBranchId.value
    refreshingLive.value = true
    try {
      const [rRes, mRes] = await Promise.all([
        supabase
          .from('retail_products')
          .select('id, current_stock')
          .eq('branch_id', branch),
        supabase
          .from('clinic_medicines')
          .select('id, current_stock')
          .eq('branch_id', branch),
      ])
      if (branch !== activeBranchId.value) return
      const map: Record<string, number> = {}
      if (!rRes.error) {
        for (const r of rRes.data ?? []) {
          map[opnameItemKey('retail', r.id)] = Number(r.current_stock || 0)
        }
      }
      if (!mRes.error) {
        for (const m of mRes.data ?? []) {
          map[opnameItemKey('medicine', m.id)] = Number(m.current_stock || 0)
        }
      }
      liveStockMap.value = map
    } finally {
      if (branch === activeBranchId.value) refreshingLive.value = false
    }
  }

  const loadDraftSession = async () => {
    const seq = ++fetchSeq
    const branch = activeBranchId.value
    loading.value = true
    try {
      const { data: sData, error: sErr } = await supabase
        .from('stock_opname_sessions')
        .select('*')
        .eq('branch_id', branch)
        .eq('status', 'draft')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()
      if (seq !== fetchSeq) return
      if (sErr) throw sErr

      session.value = (sData as OpnameSessionRow | null) ?? null
      items.value = []

      if (session.value) {
        operatorName.value = session.value.created_by || options.defaultOperator.value || 'staff'
        const { data: itData, error: itErr } = await supabase
          .from('stock_opname_items')
          .select('*')
          .eq('session_id', session.value.id)
          .eq('branch_id', branch)
          .order('counted_at', { ascending: false })
        if (seq !== fetchSeq) return
        if (itErr) throw itErr

        items.value = (itData ?? []).map((it: any) => ({
          id: it.id,
          branch_id: it.branch_id ?? branch,
          session_id: it.session_id,
          item_type: it.item_type,
          reference_id: it.reference_id,
          item_name: it.item_name,
          unit: it.unit,
          barcode_snapshot: it.barcode_snapshot ?? null,
          system_stock_at_start: Number(it.system_stock_at_start || 0),
          physical_stock: Number(it.physical_stock || 0),
          reason: it.reason ?? '',
          counted_at: it.counted_at,
          dirty: false,
        }))
      }
      await refreshLiveStocks()
    } catch (err: any) {
      if (seq !== fetchSeq) return
      options.onError(err?.message || 'Gagal memuat sesi opname.')
    } finally {
      if (seq === fetchSeq) loading.value = false
    }
  }

  const createSession = async (input: {
    scope: ScopeType
    operator: string
    notes: string
  }) => {
    const branch = activeBranchId.value
    creating.value = true
    try {
      const cleanOp = input.operator.trim() || 'staff'
      const { data, error } = await supabase
        .from('stock_opname_sessions')
        .insert({
          branch_id: branch,
          scope: input.scope,
          status: 'draft',
          notes: input.notes.trim() || null,
          created_by: cleanOp,
        })
        .select('*')
        .single()
      if (error) throw error
      invalidateCache(`products:${branch}:meta`)
      if (branch !== activeBranchId.value) return
      session.value = data as OpnameSessionRow
      operatorName.value = cleanOp
      items.value = []
      await refreshLiveStocks()
      options.onDraftChanged()
    } catch (err: any) {
      options.onError(err?.message || 'Gagal membuat sesi opname.')
    } finally {
      creating.value = false
    }
  }

  const persistSingleItem = async (row: SessionItemDraft) => {
    const branch = row.branch_id || session.value?.branch_id || activeBranchId.value
    const sid = row.session_id
    savingRow.value = true
    try {
      const payload = {
        branch_id: branch,
        session_id: sid,
        item_type: row.item_type,
        reference_id: row.reference_id,
        item_name: row.item_name,
        unit: row.unit,
        barcode_snapshot: row.barcode_snapshot,
        system_stock_at_start: row.system_stock_at_start,
        physical_stock: Math.max(0, Number(row.physical_stock || 0)),
        reason: row.reason.trim() || null,
        counted_at: new Date().toISOString(),
      }
      const { data, error } = await supabase
        .from('stock_opname_items')
        .upsert(payload, { onConflict: 'session_id,item_type,reference_id' })
        .select('id, counted_at')
        .single()
      if (error) throw error
      if (data && session.value?.id === sid) {
        row.id = data.id
        row.branch_id = branch
        row.counted_at = data.counted_at
      }
      row.dirty = false
    } catch (err: any) {
      options.onError(`Gagal menyimpan "${row.item_name}": ${err?.message || 'Terjadi kesalahan.'}`)
    } finally {
      savingRow.value = false
    }
  }

  const flushDirtyItems = async () => {
    const dirty = items.value.filter((r) => r.dirty)
    if (dirty.length === 0) return true
    const branch = session.value?.branch_id || activeBranchId.value
    try {
      const payloads = dirty.map((row) => ({
        branch_id: row.branch_id || branch,
        session_id: row.session_id,
        item_type: row.item_type,
        reference_id: row.reference_id,
        item_name: row.item_name,
        unit: row.unit,
        barcode_snapshot: row.barcode_snapshot,
        system_stock_at_start: row.system_stock_at_start,
        physical_stock: Math.max(0, Number(row.physical_stock || 0)),
        reason: row.reason.trim() || null,
        counted_at: new Date().toISOString(),
      }))
      const { error } = await supabase
        .from('stock_opname_items')
        .upsert(payloads, { onConflict: 'session_id,item_type,reference_id' })
      if (error) throw error
      dirty.forEach((r) => (r.dirty = false))
      return true
    } catch (err: any) {
      options.onError(`Gagal menyimpan perubahan item opname: ${err?.message || 'Terjadi kesalahan.'}`)
      return false
    }
  }

  const registerCatalogItem = async (entry: CatalogEntry, fromScan: boolean) => {
    if (!session.value) return
    const branch = session.value.branch_id || activeBranchId.value
    unregisteredBarcode.value = null
    const existing = items.value.find(
      (r) => r.item_type === entry.item_type && r.reference_id === entry.id
    )

    if (existing) {
      if (fromScan && scanMode.value === 'increment') {
        existing.physical_stock = Number((Number(existing.physical_stock || 0) + 1).toFixed(2))
        await persistSingleItem(existing)
        scanStatusType.value = 'success'
        scanStatusMsg.value = `${entry.name}: hitung fisik jadi ${existing.physical_stock} ${entry.unit}`
      } else {
        scanStatusType.value = 'success'
        scanStatusMsg.value = `${entry.name} sudah ada di daftar (fisik: ${existing.physical_stock} ${entry.unit}).`
      }
      const idx = items.value.indexOf(existing)
      if (idx > 0) {
        items.value.splice(idx, 1)
        items.value.unshift(existing)
      }
      return
    }

    const mapped = liveStockMap.value[opnameItemKey(entry.item_type, entry.id)]
    const startStock = mapped !== undefined ? mapped : entry.current_stock
    const initialPhysical = fromScan && scanMode.value === 'increment' ? 1 : startStock

    const row: SessionItemDraft = {
      branch_id: branch,
      session_id: session.value.id,
      item_type: entry.item_type,
      reference_id: entry.id,
      item_name: entry.name,
      unit: entry.unit,
      barcode_snapshot: entry.barcode,
      system_stock_at_start: startStock,
      physical_stock: initialPhysical,
      reason: '',
      counted_at: new Date().toISOString(),
      dirty: false,
    }
    items.value.unshift(row)
    await persistSingleItem(row)

    scanStatusType.value = 'success'
    scanStatusMsg.value =
      fromScan && scanMode.value === 'increment'
        ? `Masuk: ${entry.name} (fisik = 1 ${entry.unit} | sistem = ${startStock})`
        : `Masuk: ${entry.name} (sistem = ${startStock} ${entry.unit})`
  }

  const findByCode = (rawCode: string): CatalogEntry | null => {
    const lower = normalizeBarcode(rawCode)
    if (!lower) return null

    const byExactBarcode = catalogEntries.value.find((c) => normalizeBarcode(c.barcode) === lower)
    if (byExactBarcode) return byExactBarcode

    const byNormBarcode = catalogEntries.value.find((c) => isBarcodeMatch(c.barcode, lower))
    if (byNormBarcode) return byNormBarcode

    const bySku = catalogEntries.value.find(
      (c) => Boolean(c.sku) && normalizeBarcode(c.sku) === lower
    )
    return bySku ?? null
  }

  const handleDetectedCode = async (rawCode: string) => {
    const code = rawCode.trim()
    if (!code || !session.value) return
    const matched = findByCode(code)

    if (!matched) {
      unregisteredBarcode.value = code
      scanStatusType.value = 'warning'
      scanStatusMsg.value = `Barcode "${code}" belum terdaftar. Tutup scanner lalu tautkan ke produk.`
      return
    }

    if (session.value.scope !== 'all' && matched.item_type !== session.value.scope) {
      scanStatusType.value = 'error'
      scanStatusMsg.value = `"${matched.name}" berada di luar cakupan sesi (${session.value.scope}).`
      return
    }

    await registerCatalogItem(matched, true)
  }

  const handleSearchEnter = async (rawQuery: string) => {
    const q = rawQuery.trim()
    if (!q) return false
    const exact = findByCode(q)
    if (exact) {
      await registerCatalogItem(exact, true)
      return true
    }
    const suggestions = getSearchSuggestions(q)
    const first = suggestions[0]
    if (suggestions.length === 1 && first) {
      await registerCatalogItem(first, false)
      return true
    }
    if (suggestions.length === 0) {
      unregisteredBarcode.value = q
    }
    return false
  }

  const linkUnregisteredBarcode = async (targetKey: string) => {
    const code = unregisteredBarcode.value
    if (!code || !targetKey || !session.value) return
    const [type, id] = targetKey.split(':') as [OpnameItemType, string]
    const entry = catalogEntries.value.find((c) => c.item_type === type && c.id === id)
    if (!entry) return

    const branch = session.value.branch_id || activeBranchId.value
    linkingBarcode.value = true
    try {
      const table = type === 'retail' ? 'retail_products' : 'clinic_medicines'
      const { error } = await supabase
        .from(table)
        .update({ barcode: code })
        .eq('id', id)
        .eq('branch_id', branch)
      if (error) throw error

      invalidateCache(`products:${branch}:catalog`)
      const linkedEntry: CatalogEntry = { ...entry, barcode: code }
      unregisteredBarcode.value = null
      options.onCatalogUpdated()
      await registerCatalogItem(linkedEntry, true)
    } catch (err: any) {
      if (err?.code === '23505') {
        options.onError('Barcode tersebut sudah dipakai oleh produk/obat lain di outlet ini.')
      } else {
        options.onError(err?.message || 'Gagal menautkan barcode.')
      }
    } finally {
      linkingBarcode.value = false
    }
  }

  const loadAllScopedProducts = async () => {
    if (!session.value) return
    if (!window.confirm('Muat semua produk/obat dalam cakupan sesi ini yang belum ada di daftar?')) {
      return
    }
    const branch = session.value.branch_id || activeBranchId.value
    const sid = session.value.id
    await refreshLiveStocks()
    if (session.value?.id !== sid) return

    const existingKeys = new Set(items.value.map((r) => opnameItemKey(r.item_type, r.reference_id)))
    const toInsert = scopedCatalog.value
      .filter((c) => !existingKeys.has(opnameItemKey(c.item_type, c.id)))
      .map((c) => {
        const mapped = liveStockMap.value[opnameItemKey(c.item_type, c.id)]
        const stock = mapped !== undefined ? mapped : c.current_stock
        return {
          branch_id: branch,
          session_id: sid,
          item_type: c.item_type,
          reference_id: c.id,
          item_name: c.name,
          unit: c.unit,
          barcode_snapshot: c.barcode,
          system_stock_at_start: stock,
          physical_stock: stock,
          reason: null,
          counted_at: new Date().toISOString(),
        }
      })

    if (toInsert.length === 0) return
    savingRow.value = true
    try {
      const { error } = await supabase
        .from('stock_opname_items')
        .upsert(toInsert, { onConflict: 'session_id,item_type,reference_id' })
      if (error) throw error
      await loadDraftSession()
    } catch (err: any) {
      options.onError(err?.message || 'Gagal memuat semua item.')
    } finally {
      savingRow.value = false
    }
  }

  const adjustQty = async (row: SessionItemDraft, delta: number) => {
    const step = row.item_type === 'medicine' ? delta : Math.round(delta)
    const next = Math.max(0, Number((Number(row.physical_stock || 0) + step).toFixed(2)))
    row.physical_stock = row.item_type === 'retail' ? Math.round(next) : next
    await persistSingleItem(row)
  }

  const updateRowStock = (row: SessionItemDraft, raw: string) => {
    const num = Math.max(0, Number(raw || 0))
    row.physical_stock = row.item_type === 'retail' ? Math.round(num) : num
    row.dirty = true
  }

  const updateRowReason = (row: SessionItemDraft, val: string) => {
    row.reason = val
    row.dirty = true
  }

  const removeRow = async (row: SessionItemDraft) => {
    const branch = row.branch_id || session.value?.branch_id || activeBranchId.value
    if (row.id) {
      const { error } = await supabase
        .from('stock_opname_items')
        .delete()
        .eq('id', row.id)
        .eq('branch_id', branch)
      if (error) {
        options.onError(error?.message || 'Terjadi kesalahan.')
        return
      }
    }
    items.value = items.value.filter(
      (r) => !(r.item_type === row.item_type && r.reference_id === row.reference_id)
    )
  }

  const cancelSession = async () => {
    if (!session.value) return
    if (!window.confirm('Batalkan sesi opname draft ini? Stok produk tidak akan berubah.')) return
    const branch = session.value.branch_id || activeBranchId.value
    try {
      const { error } = await supabase
        .from('stock_opname_sessions')
        .update({ status: 'cancelled' })
        .eq('id', session.value.id)
        .eq('branch_id', branch)
      if (error) throw error
      invalidateCache(`products:${branch}:meta`)
      session.value = null
      items.value = []
      options.onDraftChanged()
      options.onClose()
    } catch (err: any) {
      options.onError(err?.message || 'Gagal membatalkan sesi opname.')
    }
  }

  const finalizeSession = async () => {
    if (!session.value || items.value.length === 0) return

    const okFlush = await flushDirtyItems()
    if (!okFlush) return
    await refreshLiveStocks()

    if (missingReasonCount.value > 0) {
      itemFilter.value = 'diff'
      options.onError(
        `Masih ada ${missingReasonCount.value} barang berselisih yang belum diisi alasannya.`
      )
      return
    }

    const adjCount = diffItems.value.length
    const confText =
      conflictItems.value.length > 0
        ? `\nPerhatian: ${conflictItems.value.length} item berubah stok selama opname (mode: ${conflictMode.value}).`
        : ''
    if (
      !window.confirm(
        `Finalisasi sesi ${session.value.session_code}?\n${items.value.length} item dihitung, ${adjCount} item akan disesuaikan stoknya.${confText}`
      )
    ) {
      return
    }

    const branch = session.value.branch_id || activeBranchId.value
    finalizing.value = true
    try {
      const { data, error } = await supabase.rpc('finalize_stock_opname', {
        p_session_id: session.value.id,
        p_finalized_by: operatorName.value.trim() || session.value.created_by || 'staff',
        p_conflict_mode: conflictMode.value,
        p_branch_id: branch,
      })
      if (error) throw error
      invalidateCache(`products:${branch}:`)
      const summary = data as { session_code: string; counted_count: number; adjusted_count: number }
      options.onDraftChanged()
      options.onCatalogUpdated()
      options.onFinalized(
        `Opname ${summary.session_code} selesai (${summary.counted_count} dihitung, ${summary.adjusted_count} stok disesuaikan).`
      )
      options.onClose()
    } catch (err: any) {
      options.onError(err?.message || 'Gagal memfinalisasi sesi opname.')
    } finally {
      finalizing.value = false
    }
  }

  const saveAndClose = async () => {
    await flushDirtyItems()
    options.onDraftChanged()
    options.onClose()
  }

  return {
    activeBranchId,
    activeBranch,
    loading,
    creating,
    finalizing,
    savingRow,
    linkingBarcode,
    refreshingLive,
    session,
    items,
    operatorName,
    scanMode,
    itemFilter,
    conflictMode,
    scanStatusMsg,
    scanStatusType,
    unregisteredBarcode,
    catalogEntries,
    conflictItems,
    diffItems,
    missingReasonCount,
    filteredItems,
    getSearchSuggestions,
    getLiveStock,
    hasConflict,
    getProjectedTarget,
    getDiff,
    resetSessionState,
    refreshLiveStocks,
    loadDraftSession,
    createSession,
    persistSingleItem,
    registerCatalogItem,
    handleDetectedCode,
    handleSearchEnter,
    linkUnregisteredBarcode,
    loadAllScopedProducts,
    adjustQty,
    updateRowStock,
    updateRowReason,
    removeRow,
    cancelSession,
    finalizeSession,
    saveAndClose,
  }
}