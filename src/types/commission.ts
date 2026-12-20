export type BranchId = 'alpha' | 'pawfect-km' | 'pawfect-bu'

export interface BranchOption {
  id: BranchId
  name: string
}

export const BRANCH_OPTIONS: BranchOption[] = [
  { id: 'alpha', name: 'Alpha Petshop' },
  { id: 'pawfect-km', name: 'Pawfect Kampung Malang' },
  { id: 'pawfect-bu', name: 'Pawfect Banyu Urip' },
]

export type CommissionCategory =
  | 'grooming'
  | 'dokter'
  | 'ongkir'
  | 'hotel'
  | 'migrasi'
  | 'lainnya'

export const CATEGORY_OPTIONS: { value: CommissionCategory; label: string }[] = [
  { value: 'grooming', label: 'Grooming' },
  { value: 'dokter', label: 'Dokter' },
  { value: 'ongkir', label: 'Ongkir' },
  { value: 'hotel', label: 'Hotel' },
  { value: 'migrasi', label: 'Migrasi / Saldo Awal' },
  { value: 'lainnya', label: 'Lainnya' },
]

export interface CommissionEmployeeLite {
  id: string
  name: string
  role: string
}

export interface CommissionDetail {
  key: string
  id: string | null
  editable: boolean
  branch_id: BranchId
  source: 'pos' | 'adjustment'
  source_code: string
  source_label: string
  invoice_id: string
  paid_at: string | null
  entry_date: string | null
  period_label: string | null
  category: string
  is_pool: boolean
  customer_name: string
  description: string
  notes: string | null
  item_count: number
  subtotal: number | null
  commission_rate: number | null
  commission_amount: number
}

export interface CommissionRow {
  staff_id: string
  staff_name: string
  staff_role: string
  is_pool: boolean
  pos_count: number
  pos_sales: number
  pos_commission: number
  adj_count: number
  adj_sales: number
  adj_commission: number
  total_count: number
  total_sales: number
  total_commission: number
  details: CommissionDetail[]
}

export interface CommissionAdjustmentPayload {
  branch_id: BranchId
  period_month: string
  period_label: string | null
  entry_date: string | null
  source: string
  category: CommissionCategory
  staff_id: string | null
  staff_label: string
  is_pool: boolean
  item_count: number
  sales_amount: number | null
  commission_rate: number | null
  commission_amount: number
  notes: string | null
  import_key: string | null
}

export interface ImportPreviewRow {
  uid: string
  selected: boolean
  block_title: string
  detected_branch_hint: 'pf' | null
  import_key: string
  source: string
  period_month: string
  period_label: string | null
  entry_date: string | null
  staff_label: string
  staff_id: string | null
  is_pool: boolean
  category: CommissionCategory
  item_count: number
  sales_amount: number | null
  commission_rate: number | null
  excel_rate: number | null
  commission_amount: number
  excel_commission_amount: number
  recalc_commission_amount: number | null
  anomaly: string | null
  notes: string | null
}

export interface ImportSkippedInfo {
  block_title: string
  row_num: number
  reason: string
}

export interface ImportParseResult {
  mode: 'horizontal_blocks' | 'table'
  source_tag: string
  sheet_name: string
  rows: ImportPreviewRow[]
  skipped: ImportSkippedInfo[]
  block_titles: string[]
}