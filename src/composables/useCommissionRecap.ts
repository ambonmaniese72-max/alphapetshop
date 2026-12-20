import { computed, ref, type Ref } from 'vue'
import { supabase } from '@/lib/supabase'
import {
  BRANCH_OPTIONS,
  DEFAULT_COMMISSION_CATEGORIES,
  type BranchId,
  type CommissionAdjustmentPayload,
  type CommissionCategoryItem,
  type CommissionEmployeeLite,
  type CommissionRow,
} from '@/types/commission'
import { exportCommissionExcel, normalizeStaffName } from '@/utils/commissionExcel'

const formatSourceLabel = (source: string) => {
  const s = (source || '').trim().toLowerCase()
  if (s === 'majoo') return 'Migrasi Majoo'
  if (s === 'manual') return 'Manual'
  if (s.startsWith('excel:')) return `Excel (${s.slice(6)})`
  return source || 'Penyesuaian'
}

const slugifyCategory = (val: string) =>
  (val || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'kategori'

const makeDefaultCategories = (branchId: BranchId): CommissionCategoryItem[] =>
  DEFAULT_COMMISSION_CATEGORIES.map((c) => ({
    id: null,
    branch_id: branchId,
    ...c,
  }))

export function useCommissionRecap(options: {
  branchId: Ref<BranchId>
  employees: Ref<CommissionEmployeeLite[]>
  month: Ref<string>
  getMonthRange: (month: string) => { startIso: string; endIso: string }
  formatRole: (role: string) => string
  formatDateTime: (iso: string | null) => string
  downloadCsv: (rows: (string | number)[][], filename: string) => void
}) {
  const rows = ref<CommissionRow[]>([])
  const categories = ref<CommissionCategoryItem[]>(makeDefaultCategories(options.branchId.value))
  const categoryTableReady = ref(true)
  const loading = ref(false)
  const saving = ref(false)
  const errorMsg = ref('')
  const noticeMsg = ref('')

  const currentBranchName = computed(
    () =>
      BRANCH_OPTIONS.find((b) => b.id === options.branchId.value)?.name ||
      options.branchId.value
  )

  const getCategoryLabel = (code: string) => {
    const key = (code || '').trim().toLowerCase()
    if (key === 'pos') return 'POS'
    const found = categories.value.find((c) => c.code.toLowerCase() === key)
    return found?.label || code || 'Lainnya'
  }

  const getCategoryDefaultRate = (code: string): number | null => {
    const key = (code || '').trim().toLowerCase()
    const found = categories.value.find((c) => c.code.toLowerCase() === key)
    if (!found || found.default_rate === null || found.default_rate === undefined) return null
    const n = Number(found.default_rate)
    return Number.isFinite(n) ? n : null
  }

  const fetchCategories = async () => {
    const { data, error } = await supabase
      .from('commission_categories')
      .select('id, branch_id, code, label, default_rate, is_system, sort_order')
      .eq('branch_id', options.branchId.value)
      .order('sort_order', { ascending: true })
      .order('label', { ascending: true })

    if (error) {
      categoryTableReady.value = false
      categories.value = makeDefaultCategories(options.branchId.value)
      return
    }

    categoryTableReady.value = true
    if (data && data.length > 0) {
      categories.value = data.map((item: any) => ({
        id: String(item.id),
        branch_id: item.branch_id as BranchId,
        code: String(item.code),
        label: String(item.label),
        default_rate:
          item.default_rate !== null && item.default_rate !== undefined
            ? Number(item.default_rate)
            : null,
        is_system: Boolean(item.is_system),
        sort_order: Number(item.sort_order ?? 100),
      }))
    } else {
      categories.value = makeDefaultCategories(options.branchId.value)
    }
  }

  const saveCategory = async (payload: {
    id: string | null
    label: string
    default_rate: number | null
  }) => {
    const cleanLabel = payload.label.trim()
    if (!cleanLabel) throw new Error('Nama kategori wajib diisi.')

    saving.value = true
    errorMsg.value = ''
    try {
      if (payload.id) {
        const { error } = await supabase
          .from('commission_categories')
          .update({
            label: cleanLabel,
            default_rate: payload.default_rate,
          })
          .eq('id', payload.id)
          .eq('branch_id', options.branchId.value)
        if (error) throw error
      } else {
        const baseCode = slugifyCategory(cleanLabel)
        const existingCodes = new Set(categories.value.map((c) => c.code.toLowerCase()))
        let nextCode = baseCode
        let suffix = 2
        while (existingCodes.has(nextCode)) {
          nextCode = `${baseCode}-${suffix}`
          suffix += 1
        }
        const maxSort = categories.value.reduce((m, c) => Math.max(m, c.sort_order || 0), 60)
        const { error } = await supabase.from('commission_categories').insert({
          branch_id: options.branchId.value,
          code: nextCode,
          label: cleanLabel,
          default_rate: payload.default_rate,
          is_system: false,
          sort_order: maxSort + 10,
        })
        if (error) throw error
      }
      await fetchCategories()
    } catch (err: any) {
      const msg = err?.message || 'Gagal menyimpan kategori komisi'
      errorMsg.value = msg.includes('commission_categories')
        ? 'Tabel commission_categories belum dibuat. Jalankan SQL kategori di Supabase terlebih dahulu.'
        : msg
      throw new Error(errorMsg.value)
    } finally {
      saving.value = false
    }
  }

  const deleteCategory = async (cat: CommissionCategoryItem) => {
    if (!cat.id) {
      throw new Error('Jalankan SQL commission_categories di Supabase terlebih dahulu.')
    }
    if (cat.code === 'ongkir') {
      throw new Error('Kategori Ongkir tidak bisa dihapus karena terhubung ke kalkulator jarak (label & rate tetap bisa diedit).')
    }
    saving.value = true
    errorMsg.value = ''
    try {
      const { error } = await supabase
        .from('commission_categories')
        .delete()
        .eq('id', cat.id)
        .eq('branch_id', options.branchId.value)
      if (error) throw error
      await fetchCategories()
    } catch (err: any) {
      errorMsg.value = err?.message || 'Gagal menghapus kategori komisi'
      throw err
    } finally {
      saving.value = false
    }
  }

  const fetchRecap = async () => {
    if (!options.month.value) return
    loading.value = true
    errorMsg.value = ''
    try {
      const { startIso, endIso } = options.getMonthRange(options.month.value)

      const posPromise =
        options.branchId.value === 'alpha'
          ? supabase
              .from('invoice_items')
              .select(
                'invoice_id, staff_id, description, subtotal, commission_rate, commission_amount, invoices!inner(status, paid_at, customer_name)'
              )
              .not('staff_id', 'is', null)
              .eq('invoices.status', 'paid')
              .gte('invoices.paid_at', startIso)
              .lt('invoices.paid_at', endIso)
          : Promise.resolve({ data: [], error: null })

      const adjPromise = supabase
        .from('commission_adjustments')
        .select(
          'id, branch_id, period_month, period_label, entry_date, source, category, staff_id, staff_label, is_pool, item_count, sales_amount, commission_rate, commission_amount, notes'
        )
        .eq('branch_id', options.branchId.value)
        .eq('period_month', options.month.value)
        .order('entry_date', { ascending: false, nullsFirst: false })
        .order('created_at', { ascending: false })

      const [posRes, adjRes] = await Promise.all([posPromise, adjPromise, fetchCategories()])
      if (posRes.error) throw posRes.error
      if (adjRes.error) throw adjRes.error

      const map = new Map<string, CommissionRow>()
      const getOrCreate = (
        key: string,
        name: string,
        role: string,
        isPool: boolean
      ): CommissionRow => {
        if (!map.has(key)) {
          map.set(key, {
            staff_id: key,
            staff_name: name,
            staff_role: role,
            is_pool: isPool,
            pos_count: 0,
            pos_sales: 0,
            pos_commission: 0,
            adj_count: 0,
            adj_sales: 0,
            adj_commission: 0,
            total_count: 0,
            total_sales: 0,
            total_commission: 0,
            details: [],
          })
        }
        return map.get(key)!
      }

      ;(posRes.data ?? []).forEach((item: any, idx: number) => {
        const sid = item.staff_id as string
        const emp = options.employees.value.find((e) => e.id === sid)
        const inv = Array.isArray(item.invoices) ? item.invoices[0] : item.invoices
        const subtotal = Number(item.subtotal || 0)
        const commRate = Number(item.commission_rate || 0)
        const commAmt = Number(item.commission_amount || 0)

        const entry = getOrCreate(sid, emp?.name || 'Karyawan', emp?.role || '', false)
        entry.pos_count += 1
        entry.pos_sales += subtotal
        entry.pos_commission += commAmt
        entry.details.push({
          key: `pos-${item.invoice_id || 'inv'}-${idx}`,
          id: null,
          editable: false,
          branch_id: options.branchId.value,
          source: 'pos',
          source_code: 'pos',
          source_label: 'POS',
          invoice_id: item.invoice_id || '',
          paid_at: inv?.paid_at || null,
          entry_date: inv?.paid_at ? String(inv.paid_at).slice(0, 10) : null,
          period_label: null,
          category: 'pos',
          is_pool: false,
          customer_name: inv?.customer_name || 'Walk-in Customer',
          description: item.description || '-',
          notes: null,
          item_count: 1,
          subtotal,
          commission_rate: commRate,
          commission_amount: commAmt,
        })
      })

      ;(adjRes.data ?? []).forEach((adj: any) => {
        const label = String(adj.staff_label || '').trim() || 'Tanpa Nama'
        const isPool = Boolean(adj.is_pool)
        const itemCount = Number(adj.item_count || 0)
        const commAmt = Number(adj.commission_amount || 0)
        const salesVal =
          adj.sales_amount !== null && adj.sales_amount !== undefined
            ? Number(adj.sales_amount)
            : null
        const rateVal =
          adj.commission_rate !== null && adj.commission_rate !== undefined
            ? Number(adj.commission_rate)
            : null

        const matchedEmp = !isPool
          ? (adj.staff_id
              ? options.employees.value.find((e) => e.id === adj.staff_id)
              : undefined) ??
            options.employees.value.find(
              (e) => normalizeStaffName(e.name) === normalizeStaffName(label)
            )
          : undefined

        const key = isPool
          ? `pool:${normalizeStaffName(label)}`
          : matchedEmp?.id || adj.staff_id || `adj:${normalizeStaffName(label)}`

        const entry = getOrCreate(
          key,
          matchedEmp?.name || label,
          matchedEmp?.role || '',
          isPool
        )
        entry.adj_count += itemCount
        entry.adj_sales += salesVal ?? 0
        entry.adj_commission += commAmt
        entry.details.push({
          key: `adj-${adj.id}`,
          id: String(adj.id),
          editable: true,
          branch_id: (adj.branch_id || options.branchId.value) as BranchId,
          source: 'adjustment',
          source_code: String(adj.source || 'manual'),
          source_label: formatSourceLabel(String(adj.source || 'manual')),
          invoice_id: '',
          paid_at: null,
          entry_date: adj.entry_date || null,
          period_label: adj.period_label || options.month.value,
          category: String(adj.category || 'lainnya'),
          is_pool: isPool,
          customer_name: '-',
          description: adj.notes || formatSourceLabel(String(adj.source || 'manual')),
          notes: adj.notes || null,
          item_count: itemCount,
          subtotal: salesVal,
          commission_rate: rateVal,
          commission_amount: commAmt,
        })
      })

      for (const entry of map.values()) {
        entry.total_count = entry.pos_count + entry.adj_count
        entry.total_sales = entry.pos_sales + entry.adj_sales
        entry.total_commission = entry.pos_commission + entry.adj_commission
        entry.details.sort((a, b) => {
          const da = a.entry_date || (a.paid_at ? a.paid_at.slice(0, 10) : '')
          const db = b.entry_date || (b.paid_at ? b.paid_at.slice(0, 10) : '')
          if (da !== db) return db.localeCompare(da)
          return a.source.localeCompare(b.source)
        })
      }

      rows.value = Array.from(map.values()).sort((a, b) => {
        if (a.is_pool !== b.is_pool) return a.is_pool ? 1 : -1
        return (
          b.total_commission - a.total_commission ||
          a.staff_name.localeCompare(b.staff_name)
        )
      })
    } catch (err: any) {
      errorMsg.value = err?.message || 'Gagal memuat rekap komisi'
      rows.value = []
    } finally {
      loading.value = false
    }
  }

  const createAdjustment = async (payload: CommissionAdjustmentPayload) => {
    saving.value = true
    errorMsg.value = ''
    noticeMsg.value = ''
    try {
      const { error } = await supabase.from('commission_adjustments').insert(payload)
      if (error) throw error
      noticeMsg.value = `Komisi "${payload.staff_label}" berhasil ditambahkan.`
      await fetchRecap()
    } catch (err: any) {
      errorMsg.value = err?.message || 'Gagal menambah data komisi'
      throw err
    } finally {
      saving.value = false
    }
  }

  const updateAdjustment = async (
    id: string,
    payload: Omit<CommissionAdjustmentPayload, 'import_key'>
  ) => {
    saving.value = true
    errorMsg.value = ''
    noticeMsg.value = ''
    try {
      const { error } = await supabase
        .from('commission_adjustments')
        .update(payload)
        .eq('id', id)
      if (error) throw error
      noticeMsg.value = `Komisi "${payload.staff_label}" berhasil diperbarui.`
      await fetchRecap()
    } catch (err: any) {
      errorMsg.value = err?.message || 'Gagal memperbarui data komisi'
      throw err
    } finally {
      saving.value = false
    }
  }

  const deleteAdjustment = async (id: string) => {
    saving.value = true
    errorMsg.value = ''
    noticeMsg.value = ''
    try {
      const { error } = await supabase
        .from('commission_adjustments')
        .delete()
        .eq('id', id)
      if (error) throw error
      noticeMsg.value = 'Baris komisi berhasil dihapus.'
      await fetchRecap()
    } catch (err: any) {
      errorMsg.value = err?.message || 'Gagal menghapus data komisi'
      throw err
    } finally {
      saving.value = false
    }
  }

  const deleteBySource = async (sourceCode: string) => {
    saving.value = true
    errorMsg.value = ''
    noticeMsg.value = ''
    try {
      const { error } = await supabase
        .from('commission_adjustments')
        .delete()
        .eq('branch_id', options.branchId.value)
        .eq('period_month', options.month.value)
        .eq('source', sourceCode)
      if (error) throw error
      noticeMsg.value = `Semua baris sumber "${sourceCode}" pada bulan ${options.month.value} dihapus.`
      await fetchRecap()
    } catch (err: any) {
      errorMsg.value = err?.message || 'Gagal menghapus batch komisi'
      throw err
    } finally {
      saving.value = false
    }
  }

  const importAdjustments = async (payloads: CommissionAdjustmentPayload[]) => {
    if (payloads.length === 0) return
    saving.value = true
    errorMsg.value = ''
    noticeMsg.value = ''
    try {
      const chunkSize = 100
      for (let i = 0; i < payloads.length; i += chunkSize) {
        const chunk = payloads.slice(i, i + chunkSize)
        const { error } = await supabase
          .from('commission_adjustments')
          .upsert(chunk, { onConflict: 'import_key' })
        if (error) throw error
      }
      noticeMsg.value = `${payloads.length} baris komisi berhasil diimpor / diperbarui.`
      await fetchRecap()
    } catch (err: any) {
      errorMsg.value = err?.message || 'Gagal mengimpor data komisi'
      throw err
    } finally {
      saving.value = false
    }
  }

  const availableSources = computed(() => {
    const map = new Map<string, { code: string; label: string; count: number; total: number }>()
    for (const r of rows.value) {
      for (const d of r.details) {
        if (!d.editable) continue
        if (!map.has(d.source_code)) {
          map.set(d.source_code, {
            code: d.source_code,
            label: d.source_label,
            count: 0,
            total: 0,
          })
        }
        const entry = map.get(d.source_code)!
        entry.count += 1
        entry.total += d.commission_amount
      }
    }
    return Array.from(map.values())
  })

  const totalItems = computed(() => rows.value.reduce((s, r) => s + r.total_count, 0))
  const totalSales = computed(() => rows.value.reduce((s, r) => s + r.total_sales, 0))
  const totalPosCommission = computed(() =>
    rows.value.reduce((s, r) => s + r.pos_commission, 0)
  )
  const totalAdjCommission = computed(() =>
    rows.value.reduce((s, r) => s + r.adj_commission, 0)
  )
  const totalCommission = computed(() =>
    rows.value.reduce((s, r) => s + r.total_commission, 0)
  )

  const exportCsv = () => {
    const csvRows: (string | number)[][] = [
      [
        'Outlet',
        'Bulan',
        'Sumber',
        'Nama Staf',
        'Pool',
        'Role',
        'Tanggal',
        'Periode',
        'Kategori',
        'Invoice',
        'Pelanggan',
        'Keterangan',
        'Jumlah Item',
        'Omzet / Subtotal (Rp)',
        'Rate (%)',
        'Komisi (Rp)',
      ],
    ]
    for (const r of rows.value) {
      for (const d of r.details) {
        csvRows.push([
          currentBranchName.value,
          options.month.value,
          d.source === 'pos' ? 'pos' : d.source_code,
          r.staff_name,
          d.is_pool ? 'ya' : 'tidak',
          r.is_pool ? 'Akun Pool' : options.formatRole(r.staff_role),
          d.source === 'pos' ? options.formatDateTime(d.paid_at) : d.entry_date || '',
          d.period_label || options.month.value,
          d.source === 'pos' ? 'POS' : getCategoryLabel(d.category),
          d.invoice_id ? `INV-${d.invoice_id.slice(0, 8).toUpperCase()}` : '',
          d.source === 'pos' ? d.customer_name : '',
          d.description,
          d.item_count,
          d.subtotal ?? '',
          d.commission_rate ?? '',
          d.commission_amount,
        ])
      }
    }
    options.downloadCsv(
      csvRows,
      `rekap-komisi-${options.branchId.value}-${options.month.value}.csv`
    )
  }

  const exportExcel = () => {
    exportCommissionExcel({
      branchId: options.branchId.value,
      branchName: currentBranchName.value,
      month: options.month.value,
      rows: rows.value,
      formatRole: options.formatRole,
      formatDateTime: options.formatDateTime,
      getCategoryLabel,
    })
  }

  return {
    rows,
    categories,
    categoryTableReady,
    loading,
    saving,
    errorMsg,
    noticeMsg,
    currentBranchName,
    availableSources,
    totalItems,
    totalSales,
    totalPosCommission,
    totalAdjCommission,
    totalCommission,
    getCategoryLabel,
    getCategoryDefaultRate,
    fetchCategories,
    saveCategory,
    deleteCategory,
    fetchRecap,
    createAdjustment,
    updateAdjustment,
    deleteAdjustment,
    deleteBySource,
    importAdjustments,
    exportCsv,
    exportExcel,
  }
}