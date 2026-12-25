<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { supabase } from '@/lib/supabase'
import { cachedFetch, getCached, invalidateCache } from '@/lib/globalCache'
import { useActiveBranch } from '@/composables/useActiveBranch'
import { useI18n } from '@/composables/useI18n'
import type { CashierShift } from '@/components/billing/CashierShiftModal.vue'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  RefreshCw,
  Plus,
  Trash2,
  ArrowDownCircle,
  ArrowUpCircle,
  Wallet,
  ReceiptText,
  X,
} from 'lucide-vue-next'

type CashMovementType = 'cash_in' | 'cash_out'
type CashCategory = 'operational' | 'change_fund' | 'withdrawal' | 'deposit' | 'other'
type InvoicePaymentType = 'deposit' | 'settlement' | 'full'

interface CashMovementRow {
  id: string
  shift_id: string | null
  movement_type: CashMovementType
  category: CashCategory
  amount: number
  description: string
  recorded_by: string
  occurred_at: string
  created_at: string
}

interface JoinedInvoiceMeta {
  status: string
  customer_name: string | null
  branch_id?: string
}

interface InvoicePaymentRow {
  id: string
  invoice_id: string
  payment_type: InvoicePaymentType
  payment_method: string
  amount: number
  created_by: string
  created_at: string
  invoices?: JoinedInvoiceMeta | JoinedInvoiceMeta[] | null
}

interface InvoiceSummaryRow {
  id: string
  total_amount: number
  payment_method: string | null
  status: string
  paid_at: string | null
  created_at: string
}

const { locale } = useI18n()
const { activeBranchId, activeBranch } = useActiveBranch()
let fetchSeq = 0

const toLocalDateStr = (d: Date) => {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

const startOfLocalDayIso = (dateStr: string) => {
  const [y = 2026, m = 1, d = 1] = dateStr.split('-').map(Number)
  return new Date(y, m - 1, d, 0, 0, 0, 0).toISOString()
}

const endOfLocalDayIso = (dateStr: string) => {
  const [y = 2026, m = 1, d = 1] = dateStr.split('-').map(Number)
  return new Date(y, m - 1, d, 23, 59, 59, 999).toISOString()
}

const shortInv = (id: string) => `INV-${id.slice(0, 8).toUpperCase()}`

const getJoinedInvoice = (row: InvoicePaymentRow): JoinedInvoiceMeta | null => {
  if (!row.invoices) return null
  return Array.isArray(row.invoices) ? row.invoices[0] ?? null : row.invoices
}

const activeTab = ref<'kasir' | 'cash_drawer'>('kasir')
const loading = ref(false)
const savingMovement = ref(false)
const deletingId = ref<string | null>(null)
const errorMsg = ref('')
const successMsg = ref('')

const dateFrom = ref(toLocalDateStr(new Date()))
const dateTo = ref(toLocalDateStr(new Date()))
const activePreset = ref<'today' | '7d' | '30d' | 'custom'>('today')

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

// Form Kas Kasir
const movementType = ref<CashMovementType>('cash_out')
const movementCategory = ref<CashCategory>('operational')
const movementAmount = ref<number>(0)
const movementDescription = ref('')
const recordedBy = ref('Kasir')

const text = computed(() =>
  locale.value === 'en'
    ? {
        title: 'Finance & Cashier Reports',
        subtitle: 'Cashier shift recap, payment breakdown (full/DP/settlement), and cash drawer in/out ledger.',
        refresh: 'Refresh',
        today: 'Today',
        days7: '7 Days',
        days30: '30 Days',
        tabCashier: 'Cashier Report',
        tabDrawer: 'Cash Drawer',
        kpiRevenue: 'Sales Collected',
        kpiCash: 'Cash Sales',
        kpiNonCash: 'Non-Cash Sales',
        kpiNetCash: 'Net Cash Movement',
        paySuffix: 'payments',
        invSuffix: 'inv',
        dpLabel: 'DP',
        dpCashLabel: 'Cash DP',
        voidLabel: 'Void',
        activeShiftTitle: 'Active Shift (Live)',
        noActiveShift: 'No open cashier shift right now.',
        cashierLabel: 'Cashier',
        openingCash: 'Opening Cash',
        liveCashSales: 'Cash Sales',
        liveNonCash: 'Non-Cash',
        expectedDrawer: 'Expected Cash in Drawer',
        addMovementShortcut: 'Record Cash In / Out',
        shiftHistoryTitle: 'Cashier Shift History',
        emptyShifts: 'No cashier shifts in selected date range.',
        paymentsTitle: 'Incoming Payments (Full / DP / Settlement)',
        emptyPayments: 'No incoming sales payments in selected date range.',
        colOpened: 'Opened',
        colClosed: 'Closed',
        colCashier: 'Cashier',
        colStatus: 'Status',
        colOpening: 'Opening',
        colExpected: 'Expected',
        colActual: 'Actual',
        colDiff: 'Difference',
        colNotes: 'Notes',
        colInvoice: 'Invoice',
        colCustomer: 'Customer',
        colPayType: 'Type',
        colMethod: 'Method',
        typeFull: 'Full',
        typeDeposit: 'DP',
        typeSettlement: 'Settlement',
        walkIn: 'Walk-in Customer',
        statusOpen: 'OPEN',
        statusClosed: 'CLOSED',
        exact: 'EXACT',
        cashIn: 'Cash In',
        cashOut: 'Cash Out',
        netCash: 'Net',
        formTitle: 'Record Cash In / Out',
        typeLabel: 'Type',
        categoryLabel: 'Category',
        amountLabel: 'Amount (Rp)',
        descLabel: 'Description',
        descPlaceholder: 'e.g. Buy gallon water, plastic bags, owner cash drop',
        recordedByLabel: 'Recorded By',
        saveMovement: 'Save Movement',
        saving: 'Saving...',
        linkedShiftHint: 'Will be linked to active shift:',
        unlinkedShiftHint: 'No active shift \u2014 entry will be saved as outside shift.',
        ledgerTitle: 'Cash Drawer History',
        emptyMovements: 'No cash movements in selected date range.',
        colTime: 'Time',
        colType: 'Type',
        colCategory: 'Category',
        colDesc: 'Description',
        colBy: 'By',
        colShift: 'Shift',
        colAmount: 'Amount',
        colAction: 'Action',
        outsideShift: 'Outside shift',
        deleteConfirm: 'Delete this cash movement entry?',
        saveSuccess: 'Cash movement recorded.',
        deleteSuccess: 'Cash movement deleted.',
        validationAmount: 'Amount must be greater than 0.',
        validationDesc: 'Please enter a short description.',
      }
    : {
        title: 'Keuangan & Laporan Kasir',
        subtitle: 'Rekap shift kasir, rincian uang masuk (lunas/DP/pelunasan), dan pencatatan Kas Kasir masuk/keluar.',
        refresh: 'Muat Ulang',
        today: 'Hari Ini',
        days7: '7 Hari',
        days30: '30 Hari',
        tabCashier: 'Laporan Kasir',
        tabDrawer: 'Kas Kasir',
        kpiRevenue: 'Uang Masuk Penjualan',
        kpiCash: 'Penjualan Tunai',
        kpiNonCash: 'Non-Tunai',
        kpiNetCash: 'Arus Kas Bersih',
        paySuffix: 'bayar',
        invSuffix: 'nota',
        dpLabel: 'DP',
        dpCashLabel: 'DP Tunai',
        voidLabel: 'Void',
        activeShiftTitle: 'Shift Aktif (Berjalan)',
        noActiveShift: 'Belum ada shift kasir yang sedang dibuka.',
        cashierLabel: 'Kasir',
        openingCash: 'Modal Awal',
        liveCashSales: 'Penjualan Tunai',
        liveNonCash: 'Non-Tunai',
        expectedDrawer: 'Uang Seharusnya di Laci',
        addMovementShortcut: 'Catat Kas Masuk / Keluar',
        shiftHistoryTitle: 'Riwayat Shift Kasir',
        emptyShifts: 'Belum ada shift kasir pada rentang tanggal ini.',
        paymentsTitle: 'Pembayaran Masuk (Full / DP / Pelunasan)',
        emptyPayments: 'Belum ada pembayaran masuk pada rentang tanggal ini.',
        colOpened: 'Buka',
        colClosed: 'Tutup',
        colCashier: 'Kasir',
        colStatus: 'Status',
        colOpening: 'Modal Awal',
        colExpected: 'Ekspektasi',
        colActual: 'Uang Fisik',
        colDiff: 'Selisih',
        colNotes: 'Catatan',
        colInvoice: 'No. Nota',
        colCustomer: 'Pelanggan',
        colPayType: 'Jenis',
        colMethod: 'Metode',
        typeFull: 'Lunas',
        typeDeposit: 'DP',
        typeSettlement: 'Pelunasan',
        walkIn: 'Pelanggan Umum',
        statusOpen: 'BUKA',
        statusClosed: 'TUTUP',
        exact: 'PAS',
        cashIn: 'Kas Masuk',
        cashOut: 'Kas Keluar',
        netCash: 'Selisih Bersih',
        formTitle: 'Catat Kas Masuk / Keluar',
        typeLabel: 'Jenis',
        categoryLabel: 'Kategori',
        amountLabel: 'Nominal (Rp)',
        descLabel: 'Keterangan',
        descPlaceholder: 'Contoh: Beli galon & plastik, tambah uang kembalian, setor owner',
        recordedByLabel: 'Dicatat Oleh',
        saveMovement: 'Simpan Catatan',
        saving: 'Menyimpan...',
        linkedShiftHint: 'Otomatis terhubung ke shift aktif:',
        unlinkedShiftHint: 'Tidak ada shift aktif \u2014 catatan disimpan di luar shift.',
        ledgerTitle: 'Riwayat Kas Kasir',
        emptyMovements: 'Belum ada catatan kas masuk/keluar pada rentang tanggal ini.',
        colTime: 'Waktu',
        colType: 'Jenis',
        colCategory: 'Kategori',
        colDesc: 'Keterangan',
        colBy: 'Pencatat',
        colShift: 'Shift',
        colAmount: 'Nominal',
        colAction: 'Aksi',
        outsideShift: 'Di luar shift',
        deleteConfirm: 'Hapus catatan Kas Kasir ini?',
        saveSuccess: 'Catatan Kas Kasir berhasil disimpan.',
        deleteSuccess: 'Catatan Kas Kasir berhasil dihapus.',
        validationAmount: 'Nominal harus lebih dari 0.',
        validationDesc: 'Isi keterangan terlebih dahulu.',
      }
)

const categoryOptions = computed<{ value: CashCategory; label: string }[]>(() =>
  locale.value === 'en'
    ? [
        { value: 'operational', label: 'Operational' },
        { value: 'change_fund', label: 'Change Fund' },
        { value: 'withdrawal', label: 'Cash Drop / Withdrawal' },
        { value: 'deposit', label: 'Deposit / Down Payment' },
        { value: 'other', label: 'Other' },
      ]
    : [
        { value: 'operational', label: 'Operasional Toko' },
        { value: 'change_fund', label: 'Uang Kembalian' },
        { value: 'withdrawal', label: 'Setoran / Tarik Tunai' },
        { value: 'deposit', label: 'Deposit / DP' },
        { value: 'other', label: 'Lainnya' },
      ]
)

const categoryLabel = (cat: string) =>
  categoryOptions.value.find((o) => o.value === cat)?.label || cat

const paymentTypeLabel = (type: InvoicePaymentType) => {
  if (type === 'deposit') return text.value.typeDeposit
  if (type === 'settlement') return text.value.typeSettlement
  return text.value.typeFull
}

const formatRp = (val: number) =>
  new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(val || 0)

const formatDateTime = (iso: string) =>
  new Date(iso).toLocaleString(locale.value === 'en' ? 'en-US' : 'id-ID', {
    day: '2-digit',
    month: 'short',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })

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
  if (found) return `${found.opened_by} (${found.status === 'open' ? text.value.statusOpen : text.value.statusClosed})`
  return `#${shiftId.slice(0, 6).toUpperCase()}`
}

interface FinanceReportPayload {
  payments: InvoicePaymentRow[]
  voidInvoices: InvoiceSummaryRow[]
  shifts: CashierShift[]
  activeShift: CashierShift | null
  movements: CashMovementRow[]
  activeShiftCashSales: number
  activeShiftCashDeposit: number
  activeShiftNonCashSales: number
  activeShiftDepositTotal: number
  activeShiftSettlementTotal: number
  activeShiftTxCount: number
  activeShiftCashIn: number
  activeShiftCashOut: number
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
</script>

<template>
  <div class="space-y-4">
    <!-- Toast Notifications -->
    <div
      v-if="errorMsg"
      class="fixed top-4 right-4 z-50 max-w-sm rounded-lg border border-destructive/40 bg-destructive text-destructive-foreground px-4 py-3 text-sm shadow-lg flex items-start gap-3"
    >
      <span class="flex-1 break-words">{{ errorMsg }}</span>
      <button type="button" @click="errorMsg = ''" class="opacity-80 hover:opacity-100">
        <X class="h-4 w-4" />
      </button>
    </div>
    <div
      v-if="successMsg"
      class="fixed top-4 right-4 z-50 max-w-sm rounded-lg border border-border bg-primary text-primary-foreground px-4 py-3 text-sm shadow-lg flex items-start gap-3"
    >
      <span class="flex-1 break-words">{{ successMsg }}</span>
      <button type="button" @click="successMsg = ''" class="opacity-80 hover:opacity-100">
        <X class="h-4 w-4" />
      </button>
    </div>

    <!-- Header -->
    <div>
      <h1 class="text-2xl font-semibold tracking-tight">{{ text.title }}</h1>
      <p class="text-sm text-muted-foreground">
        {{ text.subtitle }} — Outlet: <strong class="text-foreground">{{ activeBranch.name }}</strong>
      </p>
    </div>

    <!-- Tabs & Date Controls Toolbar -->
    <div class="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
      <div class="inline-flex rounded-md border border-border p-1 bg-muted/40 w-fit shrink-0">
        <button
          type="button"
          class="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-sm transition-colors whitespace-nowrap"
          :class="activeTab === 'kasir' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'"
          @click="activeTab = 'kasir'"
        >
          <ReceiptText class="h-4 w-4" />
          <span>{{ text.tabCashier }}</span>
        </button>
        <button
          type="button"
          class="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-sm transition-colors whitespace-nowrap"
          :class="activeTab === 'cash_drawer' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'"
          @click="activeTab = 'cash_drawer'"
        >
          <Wallet class="h-4 w-4" />
          <span>{{ text.tabDrawer }}</span>
        </button>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <div class="inline-flex rounded-md border border-border p-0.5 bg-muted/40 shrink-0">
          <button
            type="button"
            class="px-2.5 py-1 text-xs font-medium rounded-sm transition-colors whitespace-nowrap"
            :class="activePreset === 'today' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'"
            @click="applyPreset('today')"
          >
            {{ text.today }}
          </button>
          <button
            type="button"
            class="px-2.5 py-1 text-xs font-medium rounded-sm transition-colors whitespace-nowrap"
            :class="activePreset === '7d' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'"
            @click="applyPreset('7d')"
          >
            {{ text.days7 }}
          </button>
          <button
            type="button"
            class="px-2.5 py-1 text-xs font-medium rounded-sm transition-colors whitespace-nowrap"
            :class="activePreset === '30d' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'"
            @click="applyPreset('30d')"
          >
            {{ text.days30 }}
          </button>
        </div>
        <div class="flex items-center gap-1.5 shrink-0">
          <Input v-model="dateFrom" type="date" class="w-[132px] h-8 text-xs" @change="onDateChange" />
          <span class="text-xs text-muted-foreground">-</span>
          <Input v-model="dateTo" type="date" class="w-[132px] h-8 text-xs" @change="onDateChange" />
        </div>
        <Button variant="outline" size="sm" class="gap-1.5 h-8 shrink-0 whitespace-nowrap" :disabled="loading" @click="refreshAll()">
          <RefreshCw class="h-3.5 w-3.5" :class="loading ? 'animate-spin' : ''" />
          <span>{{ text.refresh }}</span>
        </Button>
      </div>
    </div>

    <!-- TAB 1: LAPORAN KASIR -->
    <div v-if="activeTab === 'kasir'" class="space-y-4">
      <!-- KPI Cards -->
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card>
          <CardHeader class="pb-1 pt-4 px-4">
            <CardTitle class="text-xs font-medium text-muted-foreground">{{ text.kpiRevenue }}</CardTitle>
          </CardHeader>
          <CardContent class="px-4 pb-4 space-y-1">
            <p class="text-lg sm:text-xl font-bold">{{ formatRp(totalRevenue) }}</p>
            <p class="text-[11px] text-muted-foreground">
              {{ payments.length }} {{ text.paySuffix }} ({{ uniqueInvoiceCount }} {{ text.invSuffix }})
              <span v-if="depositTotal > 0"> &middot; {{ text.dpLabel }} {{ formatRp(depositTotal) }}</span>
              <span v-if="voidInvoices.length > 0" class="text-destructive">
                &middot; {{ voidInvoices.length }} {{ text.voidLabel }} ({{ formatRp(voidTotal) }})
              </span>
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader class="pb-1 pt-4 px-4">
            <CardTitle class="text-xs font-medium text-muted-foreground">{{ text.kpiCash }}</CardTitle>
          </CardHeader>
          <CardContent class="px-4 pb-4 space-y-1">
            <p class="text-lg sm:text-xl font-bold">{{ formatRp(cashSalesTotal) }}</p>
            <p class="text-[11px] text-muted-foreground">
              <template v-if="cashDepositTotal > 0">
                {{ text.dpCashLabel }} {{ formatRp(cashDepositTotal) }} &middot;
              </template>
              {{ text.cashIn }}: +{{ formatRp(cashInTotal) }}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader class="pb-1 pt-4 px-4">
            <CardTitle class="text-xs font-medium text-muted-foreground">{{ text.kpiNonCash }}</CardTitle>
          </CardHeader>
          <CardContent class="px-4 pb-4 space-y-1">
            <p class="text-lg sm:text-xl font-bold">{{ formatRp(nonCashSalesTotal) }}</p>
            <p class="text-[11px] text-muted-foreground">
              QRIS {{ formatRp(qrisSalesTotal) }} &middot; Trf {{ formatRp(transferSalesTotal) }}
              <span v-if="cardSalesTotal > 0"> &middot; Card {{ formatRp(cardSalesTotal) }}</span>
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader class="pb-1 pt-4 px-4">
            <CardTitle class="text-xs font-medium text-muted-foreground">{{ text.kpiNetCash }}</CardTitle>
          </CardHeader>
          <CardContent class="px-4 pb-4 space-y-1">
            <p
              class="text-lg sm:text-xl font-bold"
              :class="netCashMovement < 0 ? 'text-destructive' : netCashMovement > 0 ? 'text-emerald-600 dark:text-emerald-400' : ''"
            >
              {{ netCashMovement > 0 ? `+${formatRp(netCashMovement)}` : formatRp(netCashMovement) }}
            </p>
            <p class="text-[11px] text-muted-foreground">
              {{ text.cashOut }}: -{{ formatRp(cashOutTotal) }}
            </p>
          </CardContent>
        </Card>
      </div>

      <!-- Active Shift Live Card -->
      <Card>
        <CardHeader class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3">
          <div class="flex items-center gap-2">
            <CardTitle class="text-base">{{ text.activeShiftTitle }}</CardTitle>
            <Badge v-if="activeShift" variant="default" class="text-[10px]">{{ text.statusOpen }}</Badge>
          </div>
          <Button size="sm" variant="outline" class="gap-1.5 w-fit" @click="openCashDrawerForm">
            <Plus class="h-3.5 w-3.5" />
            <span>{{ text.addMovementShortcut }}</span>
          </Button>
        </CardHeader>
        <CardContent>
          <div v-if="!activeShift" class="py-4 text-sm text-muted-foreground">
            {{ text.noActiveShift }}
          </div>
          <div v-else class="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
            <div class="rounded-md bg-muted/50 p-2.5">
              <p class="text-muted-foreground">{{ text.cashierLabel }}</p>
              <p class="font-semibold text-sm mt-0.5">{{ activeShift.opened_by }}</p>
              <p class="text-[10px] text-muted-foreground">{{ formatDateTime(activeShift.opened_at) }}</p>
            </div>
            <div class="rounded-md bg-muted/50 p-2.5">
              <p class="text-muted-foreground">{{ text.openingCash }}</p>
              <p class="font-semibold text-sm mt-0.5">{{ formatRp(activeShift.opening_cash) }}</p>
            </div>
            <div class="rounded-md bg-muted/50 p-2.5">
              <p class="text-muted-foreground">{{ text.liveCashSales }}</p>
              <p class="font-semibold text-sm mt-0.5">{{ formatRp(activeShiftCashSales) }}</p>
              <p class="text-[10px] text-muted-foreground">
                {{ activeShiftTxCount }} {{ text.paySuffix }}
                <span v-if="activeShiftCashDeposit > 0"> &middot; {{ text.dpLabel }} {{ formatRp(activeShiftCashDeposit) }}</span>
              </p>
            </div>
            <div class="rounded-md bg-muted/50 p-2.5">
              <p class="text-muted-foreground">{{ text.liveNonCash }}</p>
              <p class="font-semibold text-sm mt-0.5">{{ formatRp(activeShiftNonCashSales) }}</p>
              <p v-if="activeShiftDepositTotal > 0 || activeShiftSettlementTotal > 0" class="text-[10px] text-muted-foreground">
                <span v-if="activeShiftDepositTotal > 0">{{ text.dpLabel }} {{ formatRp(activeShiftDepositTotal) }}</span>
                <span v-if="activeShiftDepositTotal > 0 && activeShiftSettlementTotal > 0"> &middot; </span>
                <span v-if="activeShiftSettlementTotal > 0">{{ text.typeSettlement }} {{ formatRp(activeShiftSettlementTotal) }}</span>
              </p>
            </div>
            <div class="rounded-md bg-muted/50 p-2.5">
              <p class="text-muted-foreground">{{ text.cashIn }} / {{ text.cashOut }}</p>
              <p class="font-semibold text-[11px] text-emerald-600 dark:text-emerald-400 mt-0.5">
                +{{ formatRp(activeShiftCashIn) }}
              </p>
              <p class="font-semibold text-[11px] text-destructive">
                -{{ formatRp(activeShiftCashOut) }}
              </p>
            </div>
            <div class="rounded-md border border-primary/30 bg-primary/5 p-2.5">
              <p class="text-muted-foreground">{{ text.expectedDrawer }}</p>
              <p class="font-bold text-sm text-primary mt-0.5">{{ formatRp(activeShiftExpectedCash) }}</p>
            </div>
          </div>
        </CardContent>
      </Card>

      <!-- Shift History Table -->
      <Card>
        <CardHeader class="pb-2">
          <CardTitle class="text-base">{{ text.shiftHistoryTitle }}</CardTitle>
        </CardHeader>
        <CardContent>
          <div v-if="!loading && shifts.length === 0" class="py-8 text-center text-sm text-muted-foreground">
            {{ text.emptyShifts }}
          </div>
          <div v-else class="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{{ text.colOpened }}</TableHead>
                  <TableHead>{{ text.colClosed }}</TableHead>
                  <TableHead>{{ text.colCashier }}</TableHead>
                  <TableHead>{{ text.colStatus }}</TableHead>
                  <TableHead class="text-right">{{ text.colOpening }}</TableHead>
                  <TableHead class="text-right">{{ text.colExpected }}</TableHead>
                  <TableHead class="text-right">{{ text.colActual }}</TableHead>
                  <TableHead class="text-right">{{ text.colDiff }}</TableHead>
                  <TableHead>{{ text.colNotes }}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                <TableRow v-for="s in shifts" :key="s.id">
                  <TableCell class="text-xs whitespace-nowrap">{{ formatDateTime(s.opened_at) }}</TableCell>
                  <TableCell class="text-xs whitespace-nowrap text-muted-foreground">
                    {{ s.closed_at ? formatDateTime(s.closed_at) : '-' }}
                  </TableCell>
                  <TableCell class="font-medium text-sm">{{ s.opened_by }}</TableCell>
                  <TableCell>
                    <Badge :variant="s.status === 'open' ? 'default' : 'outline'" class="text-[10px]">
                      {{ s.status === 'open' ? text.statusOpen : text.statusClosed }}
                    </Badge>
                  </TableCell>
                  <TableCell class="text-right font-mono text-xs whitespace-nowrap">
                    {{ formatRp(Number(s.opening_cash || 0)) }}
                  </TableCell>
                  <TableCell class="text-right font-mono text-xs whitespace-nowrap">
                    {{
                      s.status === 'open' && activeShift?.id === s.id
                        ? formatRp(activeShiftExpectedCash)
                        : s.expected_cash !== null
                          ? formatRp(Number(s.expected_cash))
                          : '-'
                    }}
                  </TableCell>
                  <TableCell class="text-right font-mono text-xs whitespace-nowrap">
                    {{ s.actual_cash !== null ? formatRp(Number(s.actual_cash)) : '-' }}
                  </TableCell>
                  <TableCell class="text-right whitespace-nowrap">
                    <template v-if="s.cash_difference !== null">
                      <Badge
                        :variant="Number(s.cash_difference) < 0 ? 'destructive' : 'secondary'"
                        class="font-mono text-[10px]"
                      >
                        {{
                          Number(s.cash_difference) === 0
                            ? text.exact
                            : Number(s.cash_difference) > 0
                              ? `+${formatRp(Number(s.cash_difference))}`
                              : formatRp(Number(s.cash_difference))
                        }}
                      </Badge>
                    </template>
                    <span v-else class="text-xs text-muted-foreground">-</span>
                  </TableCell>
                  <TableCell class="text-xs text-muted-foreground max-w-[200px] truncate">
                    {{ s.notes || '-' }}
                  </TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      <!-- Incoming Payments Breakdown (Full / DP / Settlement) -->
      <Card>
        <CardHeader class="pb-2">
          <CardTitle class="text-base">{{ text.paymentsTitle }}</CardTitle>
        </CardHeader>
        <CardContent>
          <div v-if="!loading && payments.length === 0" class="py-8 text-center text-sm text-muted-foreground">
            {{ text.emptyPayments }}
          </div>
          <div v-else class="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{{ text.colTime }}</TableHead>
                  <TableHead>{{ text.colInvoice }}</TableHead>
                  <TableHead>{{ text.colCustomer }}</TableHead>
                  <TableHead>{{ text.colPayType }}</TableHead>
                  <TableHead>{{ text.colMethod }}</TableHead>
                  <TableHead>{{ text.colCashier }}</TableHead>
                  <TableHead class="text-right">{{ text.colAmount }}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                <TableRow v-for="p in payments" :key="p.id">
                  <TableCell class="text-xs whitespace-nowrap">{{ formatDateTime(p.created_at) }}</TableCell>
                  <TableCell class="font-mono text-xs font-medium whitespace-nowrap">{{ shortInv(p.invoice_id) }}</TableCell>
                  <TableCell class="text-sm">{{ getJoinedInvoice(p)?.customer_name || text.walkIn }}</TableCell>
                  <TableCell>
                    <Badge
                      variant="outline"
                      class="text-[10px] uppercase"
                      :class="
                        p.payment_type === 'deposit'
                          ? 'border-amber-500/50 bg-amber-500/10 text-amber-600 dark:text-amber-400'
                          : p.payment_type === 'settlement'
                            ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                            : ''
                      "
                    >
                      {{ paymentTypeLabel(p.payment_type) }}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <Badge variant="secondary" class="text-[10px] uppercase">{{ p.payment_method }}</Badge>
                  </TableCell>
                  <TableCell class="text-xs text-muted-foreground whitespace-nowrap">{{ p.created_by || 'kasir' }}</TableCell>
                  <TableCell class="text-right font-mono text-xs font-semibold whitespace-nowrap">
                    {{ formatRp(Number(p.amount || 0)) }}
                  </TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>

    <!-- TAB 2: KAS KASIR -->
    <div v-else class="space-y-4">
      <!-- Drawer Summary -->
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Card>
          <CardContent class="p-4 flex items-center justify-between">
            <div>
              <p class="text-xs text-muted-foreground">{{ text.cashIn }}</p>
              <p class="text-lg font-bold text-emerald-600 dark:text-emerald-400">+{{ formatRp(cashInTotal) }}</p>
            </div>
            <ArrowDownCircle class="h-6 w-6 text-emerald-600 dark:text-emerald-400 opacity-80" />
          </CardContent>
        </Card>
        <Card>
          <CardContent class="p-4 flex items-center justify-between">
            <div>
              <p class="text-xs text-muted-foreground">{{ text.cashOut }}</p>
              <p class="text-lg font-bold text-destructive">-{{ formatRp(cashOutTotal) }}</p>
            </div>
            <ArrowUpCircle class="h-6 w-6 text-destructive opacity-80" />
          </CardContent>
        </Card>
        <Card>
          <CardContent class="p-4 flex items-center justify-between">
            <div>
              <p class="text-xs text-muted-foreground">{{ text.netCash }}</p>
              <p
                class="text-lg font-bold"
                :class="netCashMovement < 0 ? 'text-destructive' : netCashMovement > 0 ? 'text-emerald-600 dark:text-emerald-400' : ''"
              >
                {{ netCashMovement > 0 ? `+${formatRp(netCashMovement)}` : formatRp(netCashMovement) }}
              </p>
            </div>
            <Wallet class="h-6 w-6 text-muted-foreground opacity-80" />
          </CardContent>
        </Card>
      </div>

      <!-- Form Kas Masuk / Keluar -->
      <Card>
        <CardHeader class="pb-3">
          <CardTitle class="text-base">{{ text.formTitle }}</CardTitle>
          <p class="text-xs text-muted-foreground">
            <template v-if="activeShift">
              {{ text.linkedShiftHint }} <span class="font-semibold text-foreground">{{ activeShift.opened_by }}</span>
              ({{ formatDateTime(activeShift.opened_at) }})
            </template>
            <template v-else>{{ text.unlinkedShiftHint }}</template>
          </p>
        </CardHeader>
        <CardContent>
          <form @submit.prevent="handleAddMovement" class="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div class="md:col-span-3 space-y-1">
              <label class="text-xs font-medium">{{ text.typeLabel }}</label>
              <div class="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  class="h-9 inline-flex items-center justify-center gap-1 rounded-md border px-2 text-xs font-medium whitespace-nowrap transition-colors"
                  :class="movementType === 'cash_in' ? 'bg-emerald-600 border-emerald-600 text-white' : 'border-input bg-background text-muted-foreground hover:text-foreground'"
                  @click="movementType = 'cash_in'"
                >
                  <ArrowDownCircle class="h-3.5 w-3.5 shrink-0" />
                  <span>{{ text.cashIn }}</span>
                </button>
                <button
                  type="button"
                  class="h-9 inline-flex items-center justify-center gap-1 rounded-md border px-2 text-xs font-medium whitespace-nowrap transition-colors"
                  :class="movementType === 'cash_out' ? 'bg-red-600 border-red-600 text-white' : 'border-input bg-background text-muted-foreground hover:text-foreground'"
                  @click="movementType = 'cash_out'"
                >
                  <ArrowUpCircle class="h-3.5 w-3.5 shrink-0" />
                  <span>{{ text.cashOut }}</span>
                </button>
              </div>
            </div>

            <div class="md:col-span-2 space-y-1">
              <label class="text-xs font-medium">{{ text.categoryLabel }}</label>
              <select
                v-model="movementCategory"
                class="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm shadow-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                <option v-for="opt in categoryOptions" :key="opt.value" :value="opt.value">
                  {{ opt.label }}
                </option>
              </select>
            </div>

            <div class="md:col-span-2 space-y-1">
              <label class="text-xs font-medium">{{ text.amountLabel }}</label>
              <Input v-model.number="movementAmount" type="number" min="1" step="1" required />
            </div>

            <div class="md:col-span-3 space-y-1">
              <label class="text-xs font-medium">{{ text.descLabel }}</label>
              <Input v-model="movementDescription" :placeholder="text.descPlaceholder" required />
            </div>

            <div class="md:col-span-2 space-y-1">
              <label class="text-xs font-medium">{{ text.recordedByLabel }}</label>
              <Input v-model="recordedBy" placeholder="Kasir" required />
            </div>

            <div class="md:col-span-12 flex justify-end pt-1">
              <Button type="submit" size="sm" class="gap-1.5" :disabled="savingMovement">
                <Plus class="h-4 w-4" />
                <span>{{ savingMovement ? text.saving : text.saveMovement }}</span>
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <!-- Ledger Table -->
      <Card>
        <CardHeader class="pb-2">
          <CardTitle class="text-base">{{ text.ledgerTitle }}</CardTitle>
        </CardHeader>
        <CardContent>
          <div v-if="!loading && movements.length === 0" class="py-8 text-center text-sm text-muted-foreground">
            {{ text.emptyMovements }}
          </div>
          <div v-else class="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{{ text.colTime }}</TableHead>
                  <TableHead>{{ text.colType }}</TableHead>
                  <TableHead>{{ text.colCategory }}</TableHead>
                  <TableHead>{{ text.colDesc }}</TableHead>
                  <TableHead>{{ text.colBy }}</TableHead>
                  <TableHead>{{ text.colShift }}</TableHead>
                  <TableHead class="text-right">{{ text.colAmount }}</TableHead>
                  <TableHead class="text-right">{{ text.colAction }}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                <TableRow v-for="m in movements" :key="m.id">
                  <TableCell class="text-xs whitespace-nowrap">{{ formatDateTime(m.occurred_at) }}</TableCell>
                  <TableCell>
                    <Badge :variant="m.movement_type === 'cash_in' ? 'secondary' : 'destructive'" class="text-[10px]">
                      {{ m.movement_type === 'cash_in' ? text.cashIn : text.cashOut }}
                    </Badge>
                  </TableCell>
                  <TableCell class="text-xs whitespace-nowrap">{{ categoryLabel(m.category) }}</TableCell>
                  <TableCell class="text-sm font-medium">{{ m.description }}</TableCell>
                  <TableCell class="text-xs">{{ m.recorded_by }}</TableCell>
                  <TableCell class="text-xs text-muted-foreground whitespace-nowrap">
                    {{ showShiftBadgeLabel(m.shift_id) }}
                  </TableCell>
                  <TableCell
                    class="text-right font-mono text-xs font-semibold whitespace-nowrap"
                    :class="m.movement_type === 'cash_in' ? 'text-emerald-600 dark:text-emerald-400' : 'text-destructive'"
                  >
                    {{ m.movement_type === 'cash_in' ? `+${formatRp(Number(m.amount))}` : `-${formatRp(Number(m.amount))}` }}
                  </TableCell>
                  <TableCell class="text-right">
                    <Button
                      size="icon"
                      variant="ghost"
                      class="h-8 w-8 text-destructive hover:text-destructive"
                      :disabled="deletingId === m.id"
                      @click="handleDeleteMovement(m)"
                    >
                      <Trash2 class="h-3.5 w-3.5" />
                    </Button>
                  </TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  </div>
</template>