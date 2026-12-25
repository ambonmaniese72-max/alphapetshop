import type { CashCategory, InvoicePaymentRow, JoinedInvoiceMeta } from '@/types/finance'

export const toLocalDateStr = (d: Date) => {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export const startOfLocalDayIso = (dateStr: string) => {
  const [y = 2026, m = 1, d = 1] = dateStr.split('-').map(Number)
  return new Date(y, m - 1, d, 0, 0, 0, 0).toISOString()
}

export const endOfLocalDayIso = (dateStr: string) => {
  const [y = 2026, m = 1, d = 1] = dateStr.split('-').map(Number)
  return new Date(y, m - 1, d, 23, 59, 59, 999).toISOString()
}

export const shortInv = (id: string) => `INV-${id.slice(0, 8).toUpperCase()}`

export const getJoinedInvoice = (row: InvoicePaymentRow): JoinedInvoiceMeta | null => {
  if (!row.invoices) return null
  return Array.isArray(row.invoices) ? row.invoices[0] ?? null : row.invoices
}

export const formatRp = (val: number) =>
  new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(val || 0)

export const formatFinanceDateTime = (iso: string, locale: string) =>
  new Date(iso).toLocaleString(locale === 'en' ? 'en-US' : 'id-ID', {
    day: '2-digit',
    month: 'short',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })

export const getFinanceCategoryOptions = (locale: string): { value: CashCategory; label: string }[] =>
  locale === 'en'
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

export const getFinanceText = (locale: string) =>
  locale === 'en'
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

export type FinanceText = ReturnType<typeof getFinanceText>
