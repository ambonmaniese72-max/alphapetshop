import type { CashierShift } from '@/components/billing/CashierShiftModal.vue'

export type CashMovementType = 'cash_in' | 'cash_out'
export type CashCategory = 'operational' | 'change_fund' | 'withdrawal' | 'deposit' | 'other'
export type InvoicePaymentType = 'deposit' | 'settlement' | 'full'
export type FinanceTab = 'kasir' | 'cash_drawer'
export type FinanceDatePreset = 'today' | '7d' | '30d' | 'custom'

export interface CashMovementRow {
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

export interface JoinedInvoiceMeta {
  status: string
  customer_name: string | null
  branch_id?: string
}

export interface InvoicePaymentRow {
  id: string
  invoice_id: string
  payment_type: InvoicePaymentType
  payment_method: string
  amount: number
  created_by: string
  created_at: string
  invoices?: JoinedInvoiceMeta | JoinedInvoiceMeta[] | null
}

export interface InvoiceSummaryRow {
  id: string
  total_amount: number
  payment_method: string | null
  status: string
  paid_at: string | null
  created_at: string
}

export interface FinanceReportPayload {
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

export interface FinanceKpiSummary {
  totalRevenue: number
  uniqueInvoiceCount: number
  depositTotal: number
  cashSalesTotal: number
  cashDepositTotal: number
  qrisSalesTotal: number
  transferSalesTotal: number
  cardSalesTotal: number
  nonCashSalesTotal: number
  voidTotal: number
  cashInTotal: number
  cashOutTotal: number
  netCashMovement: number
}

export interface FinanceLiveShiftSummary {
  cashSales: number
  cashDeposit: number
  nonCashSales: number
  depositTotal: number
  settlementTotal: number
  txCount: number
  cashIn: number
  cashOut: number
  expectedCash: number
}
