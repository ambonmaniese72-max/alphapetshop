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

export type CommissionCategory = string

export interface CommissionCategoryItem {
  id: string | null
  branch_id: BranchId
  code: string
  label: string
  default_rate: number | null
  is_system: boolean
  sort_order: number
}

export const DEFAULT_COMMISSION_CATEGORIES: Omit<
  CommissionCategoryItem,
  'id' | 'branch_id'
>[] = [
  { code: 'grooming', label: 'Grooming', default_rate: 5, is_system: true, sort_order: 10 },
  { code: 'dokter', label: 'Dokter', default_rate: null, is_system: true, sort_order: 20 },
  { code: 'ongkir', label: 'Ongkir', default_rate: 10, is_system: true, sort_order: 30 },
  { code: 'hotel', label: 'Hotel', default_rate: null, is_system: true, sort_order: 40 },
  { code: 'migrasi', label: 'Migrasi / Saldo Awal', default_rate: null, is_system: true, sort_order: 50 },
  { code: 'lainnya', label: 'Lainnya', default_rate: null, is_system: true, sort_order: 60 },
]

export const CATEGORY_OPTIONS: { value: CommissionCategory; label: string }[] =
  DEFAULT_COMMISSION_CATEGORIES.map((c) => ({ value: c.code, label: c.label }))

/**
 * Tarif ongkir per trip berdasarkan jarak (km):
 * - 0 s/d 2 km   : Rp 10.000
 * - >2 s/d <4 km : Rp 15.000 (termasuk 2.5, 2.6 - 2.9, 3.x)
 * - 4 s/d <6 km  : Rp 20.000
 * - 6 s/d <8 km  : Rp 25.000
 * Kelipatan +Rp 5.000 setiap 2 km.
 */
export function calcOngkirTariff(distanceKm: number): number {
  if (!Number.isFinite(distanceKm) || distanceKm < 0) return 0
  if (distanceKm <= 2) return 10000
  return 10000 + Math.floor(distanceKm / 2) * 5000
}

export const ONGKIR_DISTANCE_PRESETS: { label: string; km: number }[] = [
  { label: '≤2 km (10k)', km: 2 },
  { label: '2,5 km (15k)', km: 2.5 },
  { label: '4 km (20k)', km: 4 },
  { label: '6 km (25k)', km: 6 },
  { label: '8 km (30k)', km: 8 },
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