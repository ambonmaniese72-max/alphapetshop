<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { supabase } from '@/lib/supabase'
import type { RetailProduct, ClinicMedicine } from '@/types/database'
import BarcodeScannerModal from '@/components/common/BarcodeScannerModal.vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  X,
  ScanBarcode,
  Search,
  Plus,
  Minus,
  Trash2,
  AlertTriangle,
  Link2,
  CheckCircle2,
  RefreshCw,
  Package,
  Pill,
} from 'lucide-vue-next'

type ScopeType = 'all' | 'retail' | 'medicine'
type ConflictMode = 'apply_delta' | 'overwrite' | 'abort'
type ItemType = 'retail' | 'medicine'

interface OpnameSessionRow {
  id: string
  session_code: string
  scope: ScopeType
  status: 'draft' | 'finalized' | 'cancelled'
  notes: string | null
  created_by: string
  finalized_by: string | null
  created_at: string
  finalized_at: string | null
}

interface SessionItemDraft {
  id?: string
  session_id: string
  item_type: ItemType
  reference_id: string
  item_name: string
  unit: string
  barcode_snapshot: string | null
  system_stock_at_start: number
  physical_stock: number
  reason: string
  counted_at: string
  dirty?: boolean
}

interface CatalogEntry {
  item_type: ItemType
  id: string
  name: string
  sku: string | null
  barcode: string | null
  unit: string
  current_stock: number
}

const props = withDefaults(
  defineProps<{
    open: boolean
    retailProducts: RetailProduct[]
    clinicMedicines: ClinicMedicine[]
    defaultOperator?: string
  }>(),
  {
    defaultOperator: 'staff',
  }
)

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'finalized', msg: string): void
  (e: 'catalog-updated'): void
  (e: 'draft-changed'): void
  (e: 'error', msg: string): void
}>()

const loading = ref(false)
const creating = ref(false)
const finalizing = ref(false)
const savingRow = ref(false)
const linkingBarcode = ref(false)
const refreshingLive = ref(false)

const session = ref<OpnameSessionRow | null>(null)
const items = ref<SessionItemDraft[]>([])
const liveStockMap = ref<Record<string, number>>({})

// Create session form
const newScope = ref<ScopeType>('all')
const newOperator = ref('staff')
const newNotes = ref('')

// Counting UI
const scanMode = ref<'increment' | 'manual'>('increment')
const searchInput = ref('')
const itemFilter = ref<'all' | 'diff' | 'match'>('all')
const conflictMode = ref<ConflictMode>('apply_delta')

// Scanner state
const showScanner = ref(false)
const scanStatusMsg = ref<string | null>(null)
const scanStatusType = ref<'success' | 'warning' | 'error' | null>(null)

// Unregistered barcode linking
const unregisteredBarcode = ref<string | null>(null)
const linkTargetKey = ref('')
const linkSearch = ref('')

const itemKey = (type: ItemType, id: string) => `${type}:${id}`

const catalogEntries = computed<CatalogEntry[]>(() => {
  const retailList: CatalogEntry[] = props.retailProducts.map((p) => ({
    item_type: 'retail',
    id: p.id,
    name: p.name,
    sku: p.sku ?? null,
    barcode: (p as any).barcode ?? null,
    unit: p.unit,
    current_stock: Number(p.current_stock || 0),
  }))
  const medList: CatalogEntry[] = props.clinicMedicines.map((m) => ({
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

const searchSuggestions = computed(() => {
  const q = searchInput.value.toLowerCase().trim()
  if (!q) return []
  return scopedCatalog.value
    .filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.barcode ?? '').toLowerCase().includes(q) ||
        (c.sku ?? '').toLowerCase().includes(q)
    )
    .slice(0, 6)
})

const linkCandidates = computed(() => {
  const q = linkSearch.value.toLowerCase().trim()
  return catalogEntries.value
    .filter((c) => {
      if (!q) return true
      return (
        c.name.toLowerCase().includes(q) ||
        (c.sku ?? '').toLowerCase().includes(q) ||
        (c.barcode ?? '').toLowerCase().includes(q)
      )
    })
    .slice(0, 40)
})

const getLiveStock = (row: SessionItemDraft) => {
  const k = itemKey(row.item_type, row.reference_id)
  return liveStockMap.value[k] !== undefined ? liveStockMap.value[k] : row.system_stock_at_start
}

const hasConflict = (row: SessionItemDraft) => {
  return Number(getLiveStock(row)) !== Number(row.system_stock_at_start)
}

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

const refreshLiveStocks = async () => {
  refreshingLive.value = true
  try {
    const [rRes, mRes] = await Promise.all([
      supabase.from('retail_products').select('id, current_stock'),
      supabase.from('clinic_medicines').select('id, current_stock'),
    ])
    const map: Record<string, number> = {}
    if (!rRes.error) {
      for (const r of rRes.data ?? []) map[itemKey('retail', r.id)] = Number(r.current_stock || 0)
    }
    if (!mRes.error) {
      for (const m of mRes.data ?? []) map[itemKey('medicine', m.id)] = Number(m.current_stock || 0)
    }
    liveStockMap.value = map
  } finally {
    refreshingLive.value = false
  }
}

const loadDraftSession = async () => {
  loading.value = true
  try {
    const { data: sData, error: sErr } = await supabase
      .from('stock_opname_sessions')
      .select('*')
      .eq('status', 'draft')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (sErr) throw sErr

    session.value = (sData as OpnameSessionRow | null) ?? null
    items.value = []

    if (session.value) {
      newOperator.value = session.value.created_by || props.defaultOperator || 'staff'
      const { data: itData, error: itErr } = await supabase
        .from('stock_opname_items')
        .select('*')
        .eq('session_id', session.value.id)
        .order('counted_at', { ascending: false })
      if (itErr) throw itErr

      items.value = (itData ?? []).map((it: any) => ({
        id: it.id,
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
    emit('error', err.message || 'Gagal memuat sesi opname.')
  } finally {
    loading.value = false
  }
}

watch(
  () => props.open,
  (isOpen) => {
    if (!isOpen) {
      showScanner.value = false
      return
    }
    newOperator.value = props.defaultOperator || 'staff'
    newScope.value = 'all'
    newNotes.value = ''
    searchInput.value = ''
    unregisteredBarcode.value = null
    scanStatusMsg.value = null
    scanStatusType.value = null
    itemFilter.value = 'all'
    conflictMode.value = 'apply_delta'
    loadDraftSession()
  },
  { immediate: true }
)

const createSession = async () => {
  creating.value = true
  try {
    const { data, error } = await supabase
      .from('stock_opname_sessions')
      .insert({
        scope: newScope.value,
        status: 'draft',
        notes: newNotes.value.trim() || null,
        created_by: newOperator.value.trim() || 'staff',
      })
      .select('*')
      .single()
    if (error) throw error
    session.value = data as OpnameSessionRow
    items.value = []
    await refreshLiveStocks()
    emit('draft-changed')
  } catch (err: any) {
    emit('error', err.message || 'Gagal membuat sesi opname.')
  } finally {
    creating.value = false
  }
}

const persistSingleItem = async (row: SessionItemDraft) => {
  savingRow.value = true
  try {
    const payload = {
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
    }
    const { data, error } = await supabase
      .from('stock_opname_items')
      .upsert(payload, { onConflict: 'session_id,item_type,reference_id' })
      .select('id, counted_at')
      .single()
    if (error) throw error
    if (data) {
      row.id = data.id
      row.counted_at = data.counted_at
    }
    row.dirty = false
  } catch (err: any) {
    emit('error', `Gagal menyimpan "${row.item_name}": ${err.message}`)
  } finally {
    savingRow.value = false
  }
}

const flushDirtyItems = async () => {
  const dirty = items.value.filter((r) => r.dirty)
  if (dirty.length === 0) return true
  try {
    const payloads = dirty.map((row) => ({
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
    emit('error', `Gagal menyimpan perubahan item opname: ${err.message}`)
    return false
  }
}

const registerCatalogItem = async (entry: CatalogEntry, fromScan: boolean) => {
  if (!session.value) return
  unregisteredBarcode.value = null
  const existing = items.value.find(
    (r) => r.item_type === entry.item_type && r.reference_id === entry.id
  )

  if (existing) {
    if (fromScan && scanMode.value === 'increment') {
      const inc = entry.item_type === 'medicine' ? 1 : 1
      existing.physical_stock = Number((Number(existing.physical_stock || 0) + inc).toFixed(2))
      await persistSingleItem(existing)
      scanStatusType.value = 'success'
      scanStatusMsg.value = `${entry.name}: hitung fisik jadi ${existing.physical_stock} ${entry.unit}`
    } else {
      scanStatusType.value = 'success'
      scanStatusMsg.value = `${entry.name} sudah ada di daftar (fisik: ${existing.physical_stock} ${entry.unit}).`
    }
    // Pindahkan ke paling atas agar mudah terlihat
    const idx = items.value.indexOf(existing)
    if (idx > 0) {
      items.value.splice(idx, 1)
      items.value.unshift(existing)
    }
    return
  }

  const startStock = liveStockMap.value[itemKey(entry.item_type, entry.id)] ?? entry.current_stock
  const initialPhysical = fromScan && scanMode.value === 'increment' ? 1 : startStock

  const row: SessionItemDraft = {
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
  const code = rawCode.trim()
  if (!code) return null
  const lower = code.toLowerCase()

  const byBarcode = catalogEntries.value.find(
    (c) => (c.barcode ?? '').trim() === code || (c.barcode ?? '').trim().toLowerCase() === lower
  )
  if (byBarcode) return byBarcode

  const bySku = catalogEntries.value.find(
    (c) => (c.sku ?? '').trim().toLowerCase() === lower && c.sku
  )
  return bySku ?? null
}

const handleDetectedCode = async (rawCode: string) => {
  const code = rawCode.trim()
  if (!code || !session.value) return
  const matched = findByCode(code)

  if (!matched) {
    unregisteredBarcode.value = code
    linkTargetKey.value = ''
    linkSearch.value = ''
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

const handleSearchEnter = async () => {
  const q = searchInput.value.trim()
  if (!q) return
  const exact = findByCode(q)
  if (exact) {
    searchInput.value = ''
    await registerCatalogItem(exact, true)
    return
  }
  if (searchSuggestions.value.length === 1 && searchSuggestions.value[0]) {
    const only = searchSuggestions.value[0]
    searchInput.value = ''
    await registerCatalogItem(only, false)
  } else {
    unregisteredBarcode.value = q
    linkTargetKey.value = ''
    linkSearch.value = ''
  }
}

const linkUnregisteredBarcode = async () => {
  if (!unregisteredBarcode.value || !linkTargetKey.value) return
  const [type, id] = linkTargetKey.value.split(':') as [ItemType, string]
  const entry = catalogEntries.value.find((c) => c.item_type === type && c.id === id)
  if (!entry) return

  linkingBarcode.value = true
  try {
    const table = type === 'retail' ? 'retail_products' : 'clinic_medicines'
    const { error } = await supabase
      .from(table)
      .update({ barcode: unregisteredBarcode.value })
      .eq('id', id)
    if (error) throw error

    const linkedEntry: CatalogEntry = { ...entry, barcode: unregisteredBarcode.value }
    unregisteredBarcode.value = null
    linkTargetKey.value = ''
    emit('catalog-updated')
    await registerCatalogItem(linkedEntry, true)
  } catch (err: any) {
    if (err?.code === '23505') {
      emit('error', 'Barcode tersebut sudah dipakai oleh produk/obat lain.')
    } else {
      emit('error', err.message || 'Gagal menautkan barcode.')
    }
  } finally {
    linkingBarcode.value = false
  }
}

const loadAllScopedProducts = async () => {
  if (!session.value) return
  if (!window.confirm('Muat semua produk/obat dalam cakupan sesi ini yang belum ada di daftar?')) return
  await refreshLiveStocks()
  const existingKeys = new Set(items.value.map((r) => itemKey(r.item_type, r.reference_id)))
  const toInsert = scopedCatalog.value
    .filter((c) => !existingKeys.has(itemKey(c.item_type, c.id)))
    .map((c) => {
      const stock = liveStockMap.value[itemKey(c.item_type, c.id)] ?? c.current_stock
      return {
        session_id: session.value!.id,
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
    emit('error', err.message || 'Gagal memuat semua item.')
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

const markDirty = (row: SessionItemDraft) => {
  if (row.item_type === 'retail') {
    row.physical_stock = Math.max(0, Math.round(Number(row.physical_stock || 0)))
  } else {
    row.physical_stock = Math.max(0, Number(row.physical_stock || 0))
  }
  row.dirty = true
}

const removeRow = async (row: SessionItemDraft) => {
  if (row.id) {
    const { error } = await supabase.from('stock_opname_items').delete().eq('id', row.id)
    if (error) {
      emit('error', errMsg(error))
      return
    }
  }
  items.value = items.value.filter(
    (r) => !(r.item_type === row.item_type && r.reference_id === row.reference_id)
  )
}

const errMsg = (e: any) => e?.message || 'Terjadi kesalahan.'

const cancelSession = async () => {
  if (!session.value) return
  if (!window.confirm('Batalkan sesi opname draft ini? Stok produk tidak akan berubah.')) return
  try {
    const { error } = await supabase
      .from('stock_opname_sessions')
      .update({ status: 'cancelled' })
      .eq('id', session.value.id)
    if (error) throw error
    session.value = null
    items.value = []
    emit('draft-changed')
    emit('close')
  } catch (err: any) {
    emit('error', err.message || 'Gagal membatalkan sesi opname.')
  }
}

const finalizeSession = async () => {
  if (!session.value || items.value.length === 0) return

  const okFlush = await flushDirtyItems()
  if (!okFlush) return
  await refreshLiveStocks()

  if (missingReasonCount.value > 0) {
    itemFilter.value = 'diff'
    emit(
      'error',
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

  finalizing.value = true
  try {
    const { data, error } = await supabase.rpc('finalize_stock_opname', {
      p_session_id: session.value.id,
      p_finalized_by: newOperator.value.trim() || session.value.created_by || 'staff',
      p_conflict_mode: conflictMode.value,
    })
    if (error) throw error
    const summary = data as { session_code: string; counted_count: number; adjusted_count: number }
    emit('draft-changed')
    emit('catalog-updated')
    emit(
      'finalized',
      `Opname ${summary.session_code} selesai (${summary.counted_count} dihitung, ${summary.adjusted_count} stok disesuaikan).`
    )
    emit('close')
  } catch (err: any) {
    emit('error', err.message || 'Gagal memfinalisasi sesi opname.')
  } finally {
    finalizing.value = false
  }
}

const handleSaveAndClose = async () => {
  await flushDirtyItems()
  emit('draft-changed')
  emit('close')
}
</script>

<template>
  <div v-if="open" class="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-2 sm:p-4">
    <Card class="w-full max-w-5xl bg-background border-border max-h-[95vh] flex flex-col overflow-hidden">
      <CardHeader class="flex flex-row items-center justify-between pb-3 border-b border-border shrink-0">
        <div class="min-w-0">
          <CardTitle class="text-base flex flex-wrap items-center gap-2">
            <span>Sesi Stock Opname</span>
            <Badge v-if="session" variant="secondary" class="font-mono text-[10px]">
              {{ session.session_code }}
            </Badge>
            <Badge v-if="session" variant="outline" class="text-[10px]">DRAFT</Badge>
          </CardTitle>
          <p class="text-[11px] text-muted-foreground mt-0.5">
            Scan barang pakai kamera HP atau scanner Bluetooth, hasil tersimpan otomatis di database.
          </p>
        </div>
        <button type="button" @click="handleSaveAndClose" class="p-1 text-muted-foreground hover:text-foreground">
          <X class="h-4 w-4" />
        </button>
      </CardHeader>

      <CardContent class="p-3 sm:p-4 flex-1 overflow-y-auto space-y-4">
        <div v-if="loading" class="py-12 text-center text-sm text-muted-foreground">
          Memuat sesi opname...
        </div>

        <!-- Form buat sesi baru -->
        <form v-else-if="!session" @submit.prevent="createSession" class="max-w-md mx-auto py-6 space-y-4">
          <div class="space-y-1">
            <label class="text-xs font-medium">Cakupan Opname</label>
            <select v-model="newScope" class="w-full h-9 rounded-md border border-input bg-background px-3 text-sm">
              <option value="all">Semua (Produk Retail + Obat Klinik)</option>
              <option value="retail">Produk Retail Saja</option>
              <option value="medicine">Obat Klinik Saja</option>
            </select>
          </div>
          <div class="space-y-1">
            <label class="text-xs font-medium">Nama Petugas</label>
            <Input v-model="newOperator" required placeholder="Contoh: Rina / Owner" />
          </div>
          <div class="space-y-1">
            <label class="text-xs font-medium">Catatan Sesi (opsional)</label>
            <Input v-model="newNotes" placeholder="Contoh: Opname Rak Depan Akhir Bulan" />
          </div>
          <div class="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" @click="emit('close')">Batal</Button>
            <Button type="submit" :disabled="creating">{{ creating ? 'Membuat...' : 'Mulai Sesi Opname' }}</Button>
          </div>
        </form>

        <!-- Active Draft Session -->
        <template v-else>
          <!-- Toolbar Scan & Cari -->
          <div class="rounded-lg border border-border bg-muted/30 p-3 space-y-3">
            <div class="flex flex-col md:flex-row md:items-center gap-2">
              <Button type="button" class="gap-2 shrink-0" @click="showScanner = true">
                <ScanBarcode class="h-4 w-4" />
                <span>Scan Barcode HP</span>
              </Button>

              <div class="relative flex-1">
                <Search class="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <Input
                  v-model="searchInput"
                  placeholder="Scan alat Bluetooth atau cari nama / SKU / barcode (Enter)..."
                  class="pl-9 h-9 text-sm bg-background"
                  @keydown.enter.prevent="handleSearchEnter"
                />
                <div
                  v-if="searchSuggestions.length > 0"
                  class="absolute left-0 right-0 top-10 z-20 rounded-md border border-border bg-background shadow-lg divide-y divide-border"
                >
                  <button
                    v-for="cand in searchSuggestions"
                    :key="itemKey(cand.item_type, cand.id)"
                    type="button"
                    class="w-full px-3 py-2 text-left text-xs hover:bg-muted flex items-center justify-between gap-2"
                    @click="searchInput = ''; registerCatalogItem(cand, false)"
                  >
                    <div class="min-w-0">
                      <p class="font-medium truncate">{{ cand.name }}</p>
                      <p class="text-[10px] text-muted-foreground font-mono">
                        {{ cand.item_type === 'retail' ? 'Retail' : 'Obat' }}
                        <span v-if="cand.barcode"> &middot; {{ cand.barcode }}</span>
                        <span v-else-if="cand.sku"> &middot; {{ cand.sku }}</span>
                      </p>
                    </div>
                    <span class="text-[11px] text-muted-foreground shrink-0">
                      Stok: {{ cand.current_stock }} {{ cand.unit }}
                    </span>
                  </button>
                </div>
              </div>

              <Button type="button" variant="outline" size="sm" class="h-9 gap-1.5 shrink-0" @click="loadAllScopedProducts">
                <Plus class="h-3.5 w-3.5" />
                <span>Muat Semua</span>
              </Button>
            </div>

            <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div class="inline-flex rounded-md border border-border p-0.5 bg-background w-fit">
                <button
                  type="button"
                  class="px-2.5 py-1 text-xs font-medium rounded-sm transition-colors"
                  :class="scanMode === 'increment' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'"
                  @click="scanMode = 'increment'"
                >
                  Mode Auto +1
                </button>
                <button
                  type="button"
                  class="px-2.5 py-1 text-xs font-medium rounded-sm transition-colors"
                  :class="scanMode === 'manual' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'"
                  @click="scanMode = 'manual'"
                >
                  Input Manual
                </button>
              </div>
              <p class="text-[11px] text-muted-foreground">
                {{
                  scanMode === 'increment'
                    ? 'Setiap scan barang menambah hitungan fisik +1 (mulai dari 1 saat scan pertama).'
                    : 'Scan langsung memilih barang dengan angka awal = stok sistem, lalu ubah manual.'
                }}
              </p>
            </div>
          </div>

          <!-- Tautkan barcode yang belum terdaftar -->
          <div
            v-if="unregisteredBarcode"
            class="rounded-lg border border-amber-500/50 bg-amber-500/10 p-3 space-y-2"
          >
            <div class="flex items-start justify-between gap-2">
              <div class="text-xs space-y-0.5">
                <p class="font-semibold text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                  <Link2 class="h-3.5 w-3.5" />
                  <span>Barcode <span class="font-mono">{{ unregisteredBarcode }}</span> belum terdaftar</span>
                </p>
                <p class="text-muted-foreground">Pilih produk yang sesuai untuk langsung menautkan barcode & memasukkannya ke hitungan.</p>
              </div>
              <button type="button" @click="unregisteredBarcode = null"><X class="h-4 w-4" /></button>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <Input v-model="linkSearch" placeholder="Filter nama produk/obat..." class="sm:col-span-4 h-8 text-xs bg-background" />
              <select
                v-model="linkTargetKey"
                class="sm:col-span-5 h-8 rounded-md border border-input bg-background px-2 text-xs"
              >
                <option value="">-- Pilih Produk / Obat --</option>
                <option v-for="c in linkCandidates" :key="itemKey(c.item_type, c.id)" :value="itemKey(c.item_type, c.id)">
                  [{{ c.item_type === 'retail' ? 'Retail' : 'Obat' }}] {{ c.name }} ({{ c.current_stock }} {{ c.unit }})
                </option>
              </select>
              <Button
                type="button"
                size="sm"
                class="sm:col-span-3 h-8 text-xs gap-1"
                :disabled="!linkTargetKey || linkingBarcode"
                @click="linkUnregisteredBarcode"
              >
                <Link2 class="h-3.5 w-3.5" />
                <span>{{ linkingBarcode ? 'Menautkan...' : 'Tautkan & Hitung' }}</span>
              </Button>
            </div>
          </div>

          <!-- Peringatan Konflik Stok Berubah selama opname -->
          <div
            v-if="conflictItems.length > 0"
            class="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 space-y-2 text-xs"
          >
            <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <p class="font-semibold text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                <AlertTriangle class="h-4 w-4 shrink-0" />
                <span>{{ conflictItems.length }} barang berubah stoknya di sistem sejak mulai opname (ada penjualan/mutasi).</span>
              </p>
              <select
                v-model="conflictMode"
                class="h-8 rounded-md border border-input bg-background px-2 text-xs"
              >
                <option value="apply_delta">Terapkan Selisih (Disarankan)</option>
                <option value="overwrite">Timpa ke Angka Fisik</option>
                <option value="abort">Batalkan Finalisasi Jika Berubah</option>
              </select>
            </div>
          </div>

          <!-- Filter & Status Bar -->
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="inline-flex rounded-md border border-border p-0.5 bg-muted/40">
              <button
                type="button"
                class="px-2.5 py-1 text-xs font-medium rounded-sm"
                :class="itemFilter === 'all' ? 'bg-background shadow-sm text-foreground' : 'text-muted-foreground'"
                @click="itemFilter = 'all'"
              >
                Semua ({{ items.length }})
              </button>
              <button
                type="button"
                class="px-2.5 py-1 text-xs font-medium rounded-sm"
                :class="itemFilter === 'diff' ? 'bg-background shadow-sm text-foreground' : 'text-muted-foreground'"
                @click="itemFilter = 'diff'"
              >
                Selisih ({{ diffItems.length }})
              </button>
              <button
                type="button"
                class="px-2.5 py-1 text-xs font-medium rounded-sm"
                :class="itemFilter === 'match' ? 'bg-background shadow-sm text-foreground' : 'text-muted-foreground'"
                @click="itemFilter = 'match'"
              >
                Sesuai ({{ items.length - diffItems.length }})
              </button>
            </div>

            <div class="flex items-center gap-2 text-[11px] text-muted-foreground">
              <span v-if="savingRow">Menyimpan...</span>
              <Button type="button" variant="ghost" size="sm" class="h-7 px-2 text-xs gap-1" :disabled="refreshingLive" @click="refreshLiveStocks">
                <RefreshCw class="h-3 w-3" :class="refreshingLive ? 'animate-spin' : ''" />
                <span>Cek Stok Live</span>
              </Button>
            </div>
          </div>

          <!-- List Item -->
          <div v-if="filteredItems.length === 0" class="py-10 text-center text-sm text-muted-foreground border border-dashed border-border rounded-lg">
            {{ items.length === 0 ? 'Belum ada barang discan. Tekan Scan Barcode HP atau cari barang di atas.' : 'Tidak ada item pada filter ini.' }}
          </div>

          <div v-else class="space-y-2">
            <div
              v-for="row in filteredItems"
              :key="itemKey(row.item_type, row.reference_id)"
              class="rounded-lg border p-3 space-y-2 transition-colors"
              :class="
                getDiff(row) !== 0 && !row.reason.trim()
                  ? 'border-destructive/50 bg-destructive/5'
                  : hasConflict(row)
                    ? 'border-amber-500/40 bg-amber-500/5'
                    : 'border-border bg-card'
              "
            >
              <div class="flex flex-col md:flex-row md:items-center gap-3">
                <div class="flex-1 min-w-0 space-y-0.5">
                  <div class="flex items-center gap-2 flex-wrap">
                    <Package v-if="row.item_type === 'retail'" class="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                    <Pill v-else class="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                    <span class="font-medium text-sm">{{ row.item_name }}</span>
                    <Badge variant="outline" class="text-[10px]">
                      {{ row.item_type === 'retail' ? 'Retail' : 'Obat' }}
                    </Badge>
                    <span v-if="row.barcode_snapshot" class="font-mono text-[10px] text-muted-foreground">
                      {{ row.barcode_snapshot }}
                    </span>
                  </div>
                  <div class="text-[11px] text-muted-foreground flex flex-wrap gap-x-3 gap-y-0.5">
                    <span>Awal: <strong class="text-foreground">{{ row.system_stock_at_start }} {{ row.unit }}</strong></span>
                    <span v-if="hasConflict(row)" class="text-amber-700 dark:text-amber-300 font-medium">
                      Live: {{ getLiveStock(row) }} {{ row.unit }} &rarr; Hasil akhir: {{ getProjectedTarget(row) }} {{ row.unit }}
                    </span>
                  </div>
                </div>

                <!-- Controls Qty -->
                <div class="flex items-center gap-2 shrink-0">
                  <div class="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      class="h-8 w-8"
                      @click="adjustQty(row, row.item_type === 'medicine' ? -0.5 : -1)"
                    >
                      <Minus class="h-3.5 w-3.5" />
                    </Button>
                    <Input
                      v-model.number="row.physical_stock"
                      type="number"
                      min="0"
                      :step="row.item_type === 'medicine' ? '0.01' : '1'"
                      class="h-8 w-20 text-center font-mono text-sm"
                      @input="markDirty(row)"
                      @blur="persistSingleItem(row)"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      class="h-8 w-8"
                      @click="adjustQty(row, row.item_type === 'medicine' ? 0.5 : 1)"
                    >
                      <Plus class="h-3.5 w-3.5" />
                    </Button>
                  </div>

                  <Badge
                    :variant="getDiff(row) < 0 ? 'destructive' : getDiff(row) > 0 ? 'default' : 'secondary'"
                    class="min-w-[64px] justify-center font-mono text-[11px]"
                  >
                    {{ getDiff(row) > 0 ? `+${getDiff(row)}` : getDiff(row) }} {{ row.unit }}
                  </Badge>

                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    class="h-8 w-8 text-destructive hover:text-destructive"
                    @click="removeRow(row)"
                  >
                    <Trash2 class="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>

              <!-- Alasan selisih -->
              <div v-if="getDiff(row) !== 0 || row.reason" class="flex items-center gap-2">
                <Input
                  v-model="row.reason"
                  :placeholder="getDiff(row) !== 0 ? 'Alasan selisih wajib diisi (rusak, hilang, salah input, bonus)...' : 'Catatan opsional'"
                  class="h-8 text-xs bg-background"
                  :class="getDiff(row) !== 0 && !row.reason.trim() ? 'border-destructive focus-visible:ring-destructive' : ''"
                  @input="row.dirty = true"
                  @blur="persistSingleItem(row)"
                />
              </div>
            </div>
          </div>
        </template>
      </CardContent>

      <!-- Footer -->
      <div
        v-if="session"
        class="border-t border-border p-3 sm:p-4 bg-muted/20 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 shrink-0"
      >
        <div class="text-xs text-muted-foreground space-y-0.5">
          <p>
            <strong class="text-foreground">{{ items.length }}</strong> dihitung &middot;
            <strong class="text-foreground">{{ diffItems.length }}</strong> berselisih
            <span v-if="missingReasonCount > 0" class="text-destructive font-medium">
              ({{ missingReasonCount }} belum ada alasan)
            </span>
          </p>
          <p>Petugas: <span class="font-medium text-foreground">{{ newOperator }}</span></p>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <Button type="button" variant="ghost" size="sm" class="text-destructive hover:text-destructive" @click="cancelSession">
            Batalkan Sesi
          </Button>
          <Button type="button" variant="outline" size="sm" @click="handleSaveAndClose">
            Simpan Draft & Tutup
          </Button>
          <Button
            type="button"
            size="sm"
            class="gap-1.5"
            :disabled="finalizing || items.length === 0"
            @click="finalizeSession"
          >
            <CheckCircle2 class="h-4 w-4" />
            <span>{{ finalizing ? 'Memfinalisasi...' : 'Finalisasi Opname' }}</span>
          </Button>
        </div>
      </div>
    </Card>

    <BarcodeScannerModal
      :open="showScanner"
      :continuous="true"
      title="Scan Barang Opname"
      :hint="scanMode === 'increment' ? 'Mode Auto +1: setiap scan menambah hitungan fisik +1.' : 'Mode Manual: scan untuk memasukkan barang ke daftar.'"
      :status-message="scanStatusMsg"
      :status-type="scanStatusType"
      @close="showScanner = false"
      @detected="handleDetectedCode"
    />
  </div>
</template>