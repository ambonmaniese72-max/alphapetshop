export interface CommissionEmployeeLite {
  id: string
  name: string
  role: string
}

export interface CommissionDetail {
  key: string
  source: 'pos' | 'adjustment'
  source_label: string
  invoice_id: string
  paid_at: string | null
  period_label: string | null
  customer_name: string
  description: string
  item_count: number
  subtotal: number | null
  commission_rate: number | null
  commission_amount: number
}

export interface CommissionRow {
  staff_id: string
  staff_name: string
  staff_role: string
  pos_count: number
  pos_sales: number
  pos_commission: number
  adj_count: number
  adj_commission: number
  total_count: number
  total_commission: number
  details: CommissionDetail[]
}

export interface PoolCommissionRow {
  id: string
  label: string
  source: string
  period_label: string | null
  item_count: number
  commission_amount: number
  notes: string | null
}