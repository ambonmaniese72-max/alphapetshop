import { computed, onMounted, ref, watch } from 'vue'
import { supabase } from '@/lib/supabase'
import { cachedFetch, getCached, invalidateCache } from '@/lib/globalCache'
import { useActiveBranch } from '@/composables/useActiveBranch'
import { useI18n } from '@/composables/useI18n'
import type { CashierShift } from '@/components/billing/CashierShiftModal.vue'
import type {
  CashCategory,
  CashMovementRow,
  CashMovementType,
  FinanceDatePreset,
  FinanceReportPayload,
  FinanceTab,
  InvoicePaymentRow,
  InvoicePaymentType,
  InvoiceSummaryRow,
} from '@/types/finance'
import {
  endOfLocalDayIso,
  formatFinanceDateTime,
  formatRp,
  getFinanceCategoryOptions,
  getFinanceText,
  startOfLocalDayIso,
  toLocalDateStr,
} from '@/utils/finance'

export function useFinanceReport() {
  const { locale } = useI18n()
  const { activeBranchId, activeBranch } = useActiveBranch()
  let fetchSeq = 0

  const activeTab = ref<FinanceTab>('kasir')
  const loading = ref(false)
  const savingMovement = ref(false)
  const deletingId = ref<string | null>(null)
  const errorMsg = ref('')
  const successMsg = ref('')

  const dateFrom = ref(toLocalDateStr(new Date()))
  const dateTo = ref(toLocalDateStr(new Date()))
  const activePreset = ref<FinanceDatePreset>('today')

  const payments = ref<InvoicePaymentRow[]>([])
  const voidInvoices = ref<InvoiceSummaryRow[]>([])
  const shifts = ref<CashierShift[]>([])
  const movements = ref<CashMovementRow[]>([])

  const activeShift = ref<CashierShift | null>(null)
  const activeShiftCashSales = ref(0)
  const activeShiftCashDeposit = ref(0)
  const activeShiftNonCashSales = ref(0)
  const activeShiftDepositTotal = ref(0)
  const activeShiftSettlementTotal = ref(0)
  const activeShiftTxCount = ref(0)
  const activeShiftCashIn = ref(0)
  const activeShiftCashOut = ref(0)

  const movementType = ref<CashMovementType>('cash_out')
  const movementCategory = ref<CashCategory>('operational')
  const movementAmount = ref<number>(0)
  const movementDescription = ref('')
  const recordedBy = ref('Kasir')

  const text = computed(() => getFinanceText(locale.value))
  const categoryOptions = computed(() => getFinanceCategoryOptions(locale.value))

  const categoryLabel = (cat: string) =>
    categoryOptions.value.find((o) => o.value === cat)?.label || cat

  const paymentTypeLabel = (type: InvoicePaymentType) => {
    if (type === 'deposit') return text.value.typeDeposit
    if (type === 'settlement') return text.value.typeSettlement
    return text.value.typeFull
  }

  const formatDateTime = (iso: string) => formatFinanceDateTime(iso, locale.value)

  const totalRevenue = computed(() =>
    payments.value.reduce((sum, p) => sum + Number(p.amount || 0), 0)
  )

  const uniqueInvoiceCount = computed(() => new Set(payments.value.map((p) => p.invoice_id)).size)

  const depositTotal = computed(() =>
    payments.value.reduce(
      (sum, p) => (p.payment_type === 'deposit' ? sum + Number(p.amount || 0) : sum),
      0
    )
  )

  const cashSalesTotal = computed(() =>
    payments.value.reduce(
      (sum, p) =>
        String(p.payment_method || '').toLowerCase() === 'cash'
          ? sum + Number(p.amount || 0)
          : sum,
      0
    )
  )

  const cashDepositTotal = computed(() =>
    payments.value.reduce(
      (sum, p) =>
        p.payment_type === 'deposit' && String(p.payment_method || '').toLowerCase() === 'cash'
          ? sum + Number(p.amount || 0)
          : sum,
      0
    )
  )

  const qrisSalesTotal = computed(() =>
    payments.value.reduce(
      (sum, p) =>
        String(p.payment_method || '').toLowerCase() === 'qris'
          ? sum + Number(p.amount || 0)
          : sum,
      0
    )
  )

  const transferSalesTotal = computed(() =>
    payments.value.reduce(
      (sum, p) =>
        String(p.payment_method || '').toLowerCase() === 'transfer'
          ? sum + Number(p.amount || 0)
          : sum,
      0
    )
  )

  const cardSalesTotal = computed(() =>
    payments.value.reduce(
      (sum, p) =>
        String(p.payment_method || '').toLowerCase() === 'card'
          ? sum + Number(p.amount || 0)
          : sum,
      0
    )
  )

  const nonCashSalesTotal = computed(() => totalRevenue.value - cashSalesTotal.value)

  const voidTotal = computed(() =>
    voidInvoices.value.reduce((sum, inv) => sum + Number(inv.total_amount || 0), 0)
  )

  const cashInTotal = computed(() =>
    movements.value.reduce(
      (sum, m) => (m.movement_type === 'cash_in' ? sum + Number(m.amount || 0) : sum),
      0
    )
  )

  const cashOutTotal = computed(() =>
    movements.value.reduce(
      (sum, m) => (m.movement_type === 'cash_out' ? sum + Number(m.amount || 0) : sum),
      0
    )
  )

  const netCashMovement = computed(() => cashInTotal.value - cashOutTotal.value)

  const activeShiftExpectedCash = computed(() => {
    if (!activeShift.value) return 0
    return (
      Number(activeShift.value.opening_cash || 0) +
      activeShiftCashSales.value +
      activeShiftCashIn.value -
      activeShiftCashOut.value
    )
  })

  const shiftMap = computed(() => {
    const map = new Map<string, CashierShift>()
    for (const s of shifts.value) map.set(s.id, s)
    if (activeShift.value) map.set(activeShift.value.id, activeShift.value)
    return map
  })

  const showShiftBadgeLabel = (shiftId: string | null) => {
    if (!shiftId) return text.value.outsideShift
    const found = shiftMap.value.get(shiftId)
    if (found) {
      return `${found.opened_by} (${found.status === 'open' ? text.value.statusOpen : text.value.statusClosed})`
    }
    return `#${shiftId.slice(0, 6).toUpperCase()}`
  }

  const resetReportState = () => {
    payments.value = []
    voidInvoices.value = []
    shifts.value = []
    movements.value = []
    activeShift.value = null
    activeShiftCashSales.value = 0
    activeShiftCashDeposit.value = 0
    activeShiftNonCashSales.value = 0
    activeShiftDepositTotal.value = 0
    activeShiftSettlementTotal.value = 0
    activeShiftTxCount.value = 0
    activeShiftCashIn.value = 0
    activeShiftCashOut.value = 0
  }

  const applyReportData = (data: FinanceReportPayload, isBackground = false) => {
    payments.value = data.payments
    voidInvoices.value = data.voidInvoices
    shifts.value = data.shifts
    movements.value = data.movements
    activeShift.value = data.activeShift
    activeShiftCashSales.value = data.activeShiftCashSales
    activeShiftCashDeposit.value = data.activeShiftCashDeposit
    activeShiftNonCashSales.value = data.activeShiftNonCashSales
    activeShiftDepositTotal.value = data.activeShiftDepositTotal
    activeShiftSettlementTotal.value = data.activeShiftSettlementTotal
    activeShiftTxCount.value = data.activeShiftTxCount
    activeShiftCashIn.value = data.activeShiftCashIn
    activeShiftCashOut.value = data.activeShiftCashOut
    if (data.activeShift && !isBackground) {
      recordedBy.value = data.activeShift.opened_by || 'Kasir'
    }
  }

  const fetchAll = async (force = false) => {
    const seq = ++fetchSeq
    const branch = activeBranchId.value
    const from = dateFrom.value
    const to = dateTo.value
    const startIso = startOfLocalDayIso(from)
    const endIso = endOfLocalDayIso(to)
    const cacheKey = `finance:${branch}:report:${from}_${to}`
    const hasCache = !force && Boolean(getCached<FinanceReportPayload>(cacheKey))

    if (!hasCache) loading.value = true
    errorMsg.value = ''

    try {
      const data = await cachedFetch<FinanceReportPayload>(
        cacheKey,
        async () => {
          const errs: string[] = []
          const [payRes, voidRes, shiftsRes, activeShiftRes, movRes] = await Promise.all([
            supabase
              .from('invoice_payments')
              .select('id, invoice_id, payment_type, payment_method, amount, created_by, created_at, invoices!inner(status, customer_name, branch_id)')
              .eq('branch_id', branch)
              .eq('invoices.branch_id', branch)
              .neq('invoices.status', 'void')
              .gte('created_at', startIso)
              .lte('created_at', endIso)
              .order('created_at', { ascending: false })
              .limit(500),
            supabase
              .from('invoices')
              .select('id, total_amount, payment_method, status, paid_at, created_at')
              .eq('branch_id', branch)
              .eq('status', 'void')
              .gte('created_at', startIso)
              .lte('created_at', endIso)
              .limit(200),
            supabase
              .from('cashier_shifts')
              .select('*')
              .eq('branch_id', branch)
              .gte('opened_at', startIso)
              .lte('opened_at', endIso)
              .order('opened_at', { ascending: false })
              .limit(100),
            supabase
              .from('cashier_shifts')
              .select('*')
              .eq('branch_id', branch)
              .eq('status', 'open')
              .order('opened_at', { ascending: false })
              .limit(1)
              .maybeSingle(),
            supabase
              .from('cashier_cash_movements')
              .select('*')
              .eq('branch_id', branch)
              .gte('occurred_at', startIso)
              .lte('occurred_at', endIso)
              .order('occurred_at', { ascending: false })
              .limit(300),
          ])

          if (payRes.error) errs.push(`Payments: ${payRes.error.message}`)
          if (voidRes.error) errs.push(`Invoices (void): ${voidRes.error.message}`)
          if (shiftsRes.error) errs.push(`Shifts: ${shiftsRes.error.message}`)
          if (activeShiftRes.error) errs.push(`Active shift: ${activeShiftRes.error.message}`)
          if (movRes.error) errs.push(`Cash drawer: ${movRes.error.message}`)

          const shift = activeShiftRes.error
            ? null
            : ((activeShiftRes.data as CashierShift | null) ?? null)

          let liveCashSales = 0
          let liveCashDeposit = 0
          let liveNonCashSales = 0
          let liveDepositTotal = 0
          let liveSettlementTotal = 0
          let liveTxCount = 0
          let liveCashIn = 0
          let liveCashOut = 0

          if (shift) {
            const [livePayRes, liveMovRes] = await Promise.all([
              supabase
                .from('invoice_payments')
                .select('amount, payment_method, payment_type, invoices!inner(status, branch_id)')
                .eq('branch_id', branch)
                .eq('invoices.branch_id', branch)
                .neq('invoices.status', 'void')
                .gte('created_at', shift.opened_at),
              supabase
                .from('cashier_cash_movements')
                .select('movement_type, amount')
                .eq('shift_id', shift.id)
                .eq('branch_id', branch),
            ])

            if (livePayRes.error) {
              errs.push(`Live shift sales: ${livePayRes.error.message}`)
            } else {
              for (const p of livePayRes.data ?? []) {
                const amt = Number(p.amount || 0)
                const method = String(p.payment_method || '').toLowerCase()
                if (method === 'cash') {
                  liveCashSales += amt
                  if (p.payment_type === 'deposit') liveCashDeposit += amt
                } else {
                  liveNonCashSales += amt
                }
                if (p.payment_type === 'deposit') liveDepositTotal += amt
                else if (p.payment_type === 'settlement') liveSettlementTotal += amt
              }
              liveTxCount = (livePayRes.data ?? []).length
            }

            if (liveMovRes.error) {
              errs.push(`Live shift drawer: ${liveMovRes.error.message}`)
            } else {
              for (const m of liveMovRes.data ?? []) {
                const amt = Number(m.amount || 0)
                if (m.movement_type === 'cash_in') liveCashIn += amt
                else if (m.movement_type === 'cash_out') liveCashOut += amt
              }
            }
          }

          if (errs.length > 0) {
            throw new Error(errs.join(' | '))
          }

          return {
            payments: (payRes.data ?? []) as InvoicePaymentRow[],
            voidInvoices: (voidRes.data ?? []) as InvoiceSummaryRow[],
            shifts: (shiftsRes.data ?? []) as CashierShift[],
            activeShift: shift,
            movements: (movRes.data ?? []) as CashMovementRow[],
            activeShiftCashSales: liveCashSales,
            activeShiftCashDeposit: liveCashDeposit,
            activeShiftNonCashSales: liveNonCashSales,
            activeShiftDepositTotal: liveDepositTotal,
            activeShiftSettlementTotal: liveSettlementTotal,
            activeShiftTxCount: liveTxCount,
            activeShiftCashIn: liveCashIn,
            activeShiftCashOut: liveCashOut,
          }
        },
        {
          staleMs: 30_000,
          force,
          onBackgroundUpdate: (fresh: FinanceReportPayload) => {
            if (
              seq !== fetchSeq ||
              branch !== activeBranchId.value ||
              from !== dateFrom.value ||
              to !== dateTo.value
            ) return
            applyReportData(fresh, true)
          },
        }
      )

      if (
        seq !== fetchSeq ||
        branch !== activeBranchId.value ||
        from !== dateFrom.value ||
        to !== dateTo.value
      ) return
      applyReportData(data, false)
    } catch (err: any) {
      if (
        seq !== fetchSeq ||
        branch !== activeBranchId.value ||
        from !== dateFrom.value ||
        to !== dateTo.value
      ) return
      errorMsg.value = err.message || 'Gagal memuat data keuangan.'
    } finally {
      if (seq === fetchSeq) loading.value = false
    }
  }

  const refreshAll = () => {
    invalidateCache(`finance:${activeBranchId.value}:`)
    return fetchAll(true)
  }

  const applyPreset = (preset: 'today' | '7d' | '30d') => {
    const end = new Date()
    const start = new Date()
    if (preset === '7d') start.setDate(end.getDate() - 6)
    else if (preset === '30d') start.setDate(end.getDate() - 29)
    activePreset.value = preset
    dateFrom.value = toLocalDateStr(start)
    dateTo.value = toLocalDateStr(end)
    fetchAll()
  }

  const onDateChange = () => {
    activePreset.value = 'custom'
    fetchAll()
  }

  const handleAddMovement = async () => {
    errorMsg.value = ''
    successMsg.value = ''
    const amt = Number(movementAmount.value || 0)
    const desc = movementDescription.value.trim()
    if (amt <= 0) {
      errorMsg.value = text.value.validationAmount
      return
    }
    if (!desc) {
      errorMsg.value = text.value.validationDesc
      return
    }

    const branch = activeBranchId.value
    savingMovement.value = true
    try {
      const { error } = await supabase.from('cashier_cash_movements').insert({
        branch_id: branch,
        shift_id: activeShift.value?.id ?? null,
        movement_type: movementType.value,
        category: movementCategory.value,
        amount: amt,
        description: desc,
        recorded_by: recordedBy.value.trim() || activeShift.value?.opened_by || 'Kasir',
        occurred_at: new Date().toISOString(),
      })
      if (error) throw error
      invalidateCache(`finance:${branch}:`)
      if (branch !== activeBranchId.value) return
      movementAmount.value = 0
      movementDescription.value = ''
      successMsg.value = text.value.saveSuccess
      await fetchAll(true)
    } catch (err: any) {
      errorMsg.value = err.message || 'Gagal menyimpan catatan Kas Kasir.'
    } finally {
      savingMovement.value = false
    }
  }

  const handleDeleteMovement = async (row: CashMovementRow) => {
    if (!window.confirm(`${text.value.deleteConfirm}\n\n${row.description} (${formatRp(row.amount)})`)) {
      return
    }
    const branch = activeBranchId.value
    deletingId.value = row.id
    errorMsg.value = ''
    successMsg.value = ''
    try {
      const { error } = await supabase
        .from('cashier_cash_movements')
        .delete()
        .eq('id', row.id)
        .eq('branch_id', branch)
      if (error) throw error
      invalidateCache(`finance:${branch}:`)
      if (branch !== activeBranchId.value) return
      successMsg.value = text.value.deleteSuccess
      await fetchAll(true)
    } catch (err: any) {
      errorMsg.value = err.message || 'Gagal menghapus catatan Kas Kasir.'
    } finally {
      deletingId.value = null
    }
  }

  const openCashDrawerForm = () => {
    activeTab.value = 'cash_drawer'
  }

  watch(activeBranchId, (newBranch) => {
    errorMsg.value = ''
    successMsg.value = ''
    recordedBy.value = 'Kasir'
    if (!getCached<FinanceReportPayload>(`finance:${newBranch}:report:${dateFrom.value}_${dateTo.value}`)) {
      resetReportState()
    }
    fetchAll()
  })

  onMounted(() => fetchAll())

  return {
    activeBranch,
    activeTab,
    loading,
    savingMovement,
    deletingId,
    errorMsg,
    successMsg,
    dateFrom,
    dateTo,
    activePreset,
    payments,
    voidInvoices,
    shifts,
    movements,
    activeShift,
    activeShiftCashSales,
    activeShiftCashDeposit,
    activeShiftNonCashSales,
    activeShiftDepositTotal,
    activeShiftSettlementTotal,
    activeShiftTxCount,
    activeShiftCashIn,
    activeShiftCashOut,
    activeShiftExpectedCash,
    movementType,
    movementCategory,
    movementAmount,
    movementDescription,
    recordedBy,
    text,
    categoryOptions,
    categoryLabel,
    paymentTypeLabel,
    formatDateTime,
    totalRevenue,
    uniqueInvoiceCount,
    depositTotal,
    cashSalesTotal,
    cashDepositTotal,
    qrisSalesTotal,
    transferSalesTotal,
    cardSalesTotal,
    nonCashSalesTotal,
    voidTotal,
    cashInTotal,
    cashOutTotal,
    netCashMovement,
    showShiftBadgeLabel,
    refreshAll,
    applyPreset,
    onDateChange,
    handleAddMovement,
    handleDeleteMovement,
    openCashDrawerForm,
  }
}
