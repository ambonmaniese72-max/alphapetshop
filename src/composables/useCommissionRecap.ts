import { computed, ref, type Ref } from 'vue'
import { supabase } from '@/lib/supabase'
import { cachedFetch, getCached, invalidateCache } from '@/lib/globalCache'
import {
  BRANCH_OPTIONS,
  type BranchId,
  type CommissionAdjustmentPayload,
  type CommissionEmployeeLite,
  type CommissionRow,
} from '@/types/commission'
import { useCommissionCategories } from '@/composables/useCommissionCategories'
import { getCommissionPeriodRange } from '@/utils/commissionPeriod'
import {
  buildCategorySummary,
  buildCommissionRows,
} from '@/utils/commissionRecapBuilder'
import { exportCommissionExcel } from '@/utils/commissionExcel'

const RECAP_STALE_MS = 45_000

interface CachedRecapPayload {
  rows: CommissionRow[]
  staffCategoryTotals: Record<string, Record<string, number>>
}

export function useCommissionRecap(options: {
  branchId: Ref<BranchId>
  employees: Ref<CommissionEmployeeLite[]>
  month: Ref<string>
  formatRole: (role: string) => string
  formatDateTime: (iso: string | null) => string
  downloadCsv: (rows: (string | number)[][], filename: string) => void
}) {
  const rows = ref<CommissionRow[]>([])
  const staffCategoryTotals = ref<Record<string, Record<string, number>>>({})
  const loading = ref(false)
  const saving = ref(false)
  const errorMsg = ref('')
  const noticeMsg = ref('')

  const {
    categories,
    categoryTableReady,
    getCategoryLabel,
    getCategoryDefaultRate,
    fetchCategories,
    saveCategory,
    deleteCategory,
  } = useCommissionCategories({
    branchId: options.branchId,
    saving,
    errorMsg,
  })

  const currentBranchName = computed(
    () =>
      BRANCH_OPTIONS.find((b) => b.id === options.branchId.value)?.name ||
      options.branchId.value
  )

  const periodRange = computed(() => getCommissionPeriodRange(options.month.value))

  const recapCacheKey = (bid: BranchId, periodKey: string) =>
    `commission:recap:${bid}:${periodKey}`

  const invalidateBranchCommission = (bid: BranchId) => {
    invalidateCache(`commission:recap:${bid}:`)
    invalidateCache(`commission:today:${bid}:`)
  }

  const fetchRecap = async (force = false) => {
    const periodKey = options.month.value
    const bid = options.branchId.value
    if (!periodKey) return

    const range = getCommissionPeriodRange(periodKey)
    const key = recapCacheKey(bid, periodKey)
    const cached = !force ? getCached<CachedRecapPayload>(key) : undefined

    if (cached) {
      rows.value = cached.rows
      staffCategoryTotals.value = cached.staffCategoryTotals
      loading.value = false
    } else {
      loading.value = true
    }

    errorMsg.value = ''
    try {
      const fetchPayload = async (): Promise<CachedRecapPayload> => {
        const adjFilter = `and(entry_date.gte.${range.startDate},entry_date.lt.${range.endDateExclusive}),and(entry_date.is.null,period_month.eq.${periodKey})`

        const posPromise = supabase
          .from('invoice_items')
          .select(
            'invoice_id, staff_id, description, subtotal, commission_rate, commission_amount, invoices!inner(status, paid_at, customer_name, branch_id)'
          )
          .eq('branch_id', bid)
          .eq('invoices.branch_id', bid)
          .not('staff_id', 'is', null)
          .eq('invoices.status', 'paid')
          .gte('invoices.paid_at', range.startIso)
          .lt('invoices.paid_at', range.endIso)

        const adjPromise = supabase
          .from('commission_adjustments')
          .select(
            'id, branch_id, period_month, period_label, entry_date, source, category, staff_id, staff_label, is_pool, item_count, sales_amount, commission_rate, commission_amount, notes'
          )
          .eq('branch_id', bid)
          .or(adjFilter)
          .order('entry_date', { ascending: false, nullsFirst: false })
          .order('created_at', { ascending: false })

        const [posRes, adjRes] = await Promise.all([
          posPromise,
          adjPromise,
          fetchCategories(force),
        ])
        if (posRes.error) throw posRes.error
        if (adjRes.error) throw adjRes.error

        return buildCommissionRows({
          branchId: bid,
          periodKey,
          periodLabel: range.label,
          employees: options.employees.value,
          posData: posRes.data ?? [],
          adjData: adjRes.data ?? [],
        })
      }

      const result = await cachedFetch(key, fetchPayload, {
        staleMs: RECAP_STALE_MS,
        force,
        onBackgroundUpdate: (fresh) => {
          if (options.branchId.value === bid && options.month.value === periodKey) {
            rows.value = fresh.rows
            staffCategoryTotals.value = fresh.staffCategoryTotals
          }
        },
      })

      if (options.branchId.value === bid && options.month.value === periodKey) {
        rows.value = result.rows
        staffCategoryTotals.value = result.staffCategoryTotals
      }
    } catch (err: any) {
      errorMsg.value = err?.message || 'Gagal memuat rekap komisi'
      if (!cached) {
        rows.value = []
        staffCategoryTotals.value = {}
      }
    } finally {
      loading.value = false
    }
  }

  const createAdjustment = async (payload: CommissionAdjustmentPayload) => {
    saving.value = true
    errorMsg.value = ''
    noticeMsg.value = ''
    try {
      const { error } = await supabase
        .from('commission_adjustments')
        .insert(payload)
      if (error) throw error
      invalidateBranchCommission(options.branchId.value)
      noticeMsg.value = `Komisi "${payload.staff_label}" berhasil ditambahkan.`
      await fetchRecap(true)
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
        .eq('branch_id', options.branchId.value)
      if (error) throw error
      invalidateBranchCommission(options.branchId.value)
      noticeMsg.value = `Komisi "${payload.staff_label}" berhasil diperbarui.`
      await fetchRecap(true)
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
        .eq('branch_id', options.branchId.value)
      if (error) throw error
      invalidateBranchCommission(options.branchId.value)
      noticeMsg.value = 'Baris komisi berhasil dihapus.'
      await fetchRecap(true)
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
      const range = getCommissionPeriodRange(options.month.value)
      const adjFilter = `and(entry_date.gte.${range.startDate},entry_date.lt.${range.endDateExclusive}),and(entry_date.is.null,period_month.eq.${options.month.value})`

      const { error } = await supabase
        .from('commission_adjustments')
        .delete()
        .eq('branch_id', options.branchId.value)
        .eq('source', sourceCode)
        .or(adjFilter)
      if (error) throw error
      invalidateBranchCommission(options.branchId.value)
      noticeMsg.value = `Semua baris sumber "${sourceCode}" pada periode ${range.label} dihapus.`
      await fetchRecap(true)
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
      invalidateBranchCommission(options.branchId.value)
      noticeMsg.value = `${payloads.length} baris komisi berhasil diimpor / diperbarui.`
      await fetchRecap(true)
    } catch (err: any) {
      errorMsg.value = err?.message || 'Gagal mengimpor data komisi'
      throw err
    } finally {
      saving.value = false
    }
  }

  const availableSources = computed(() => {
    const map = new Map<
      string,
      { code: string; label: string; count: number; total: number }
    >()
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

  const categoryBreakdown = computed(() =>
    buildCategorySummary(rows.value, getCategoryLabel)
  )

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
    const range = periodRange.value
    const csvRows: (string | number)[][] = [
      [
        'Outlet',
        'Periode Cut-off',
        'Sumber',
        'Nama Staf',
        'Pool',
        'Role',
        'Tanggal',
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
          range.label,
          d.source === 'pos' ? 'pos' : d.source_code,
          r.staff_name,
          d.is_pool ? 'ya' : 'tidak',
          r.is_pool ? 'Akun Pool' : options.formatRole(r.staff_role),
          d.source === 'pos' ? options.formatDateTime(d.paid_at) : d.entry_date || '',
          d.source === 'pos' ? 'POS Kasir' : getCategoryLabel(d.category),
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
    staffCategoryTotals,
    categoryBreakdown,
    periodRange,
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