export type ScopeType = 'all' | 'retail' | 'medicine'
export type ConflictMode = 'apply_delta' | 'overwrite' | 'abort'
export type OpnameItemType = 'retail' | 'medicine'

export interface OpnameSessionRow {
  id: string
  branch_id?: string
  session_code: string
  scope: ScopeType
  status: 'draft' | 'finalized' | 'cancelled'
  notes: string | null
  created_by: string
  finalized_by: string | null
  created_at: string
  finalized_at: string | null
}

export interface SessionItemDraft {
  id?: string
  branch_id?: string
  session_id: string
  item_type: OpnameItemType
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

export interface CatalogEntry {
  item_type: OpnameItemType
  id: string
  name: string
  sku: string | null
  barcode: string | null
  unit: string
  current_stock: number
}

export const opnameItemKey = (type: OpnameItemType, id: string) => `${type}:${id}`