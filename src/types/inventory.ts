export type InventoryItemType = 'retail' | 'medicine'

export type WasteReason = 'expired' | 'damaged' | 'broken' | 'lost' | 'other'

export const WASTE_REASON_OPTIONS: { value: WasteReason; label: string }[] = [
  { value: 'expired', label: 'Kedaluwarsa (Expired)' },
  { value: 'damaged', label: 'Rusak / Kemasan Robek' },
  { value: 'broken', label: 'Pecah / Tumpah' },
  { value: 'lost', label: 'Hilang / Selisih' },
  { value: 'other', label: 'Lainnya' },
]

export const WASTE_REASON_LABELS: Record<WasteReason, string> = {
  expired: 'Kedaluwarsa',
  damaged: 'Rusak',
  broken: 'Pecah / Tumpah',
  lost: 'Hilang',
  other: 'Lainnya',
}

export interface InventoryCatalogOption {
  item_type: InventoryItemType
  reference_id: string
  name: string
  unit: string
  current_stock: number
  default_cost: number
  sku: string | null
  barcode: string | null
}

export interface PurchaseInvoiceRow {
  id: string
  branch_id: string
  invoice_number: string | null
  supplier_name: string
  purchase_date: string
  total_amount: number
  notes: string | null
  created_by: string
  created_at: string
}

export interface PurchaseInvoiceItemRow {
  id: string
  purchase_invoice_id: string
  branch_id: string
  item_type: InventoryItemType
  reference_id: string
  item_name: string
  unit: string
  qty: number
  unit_cost: number
  subtotal: number
  created_at: string
}

export interface PurchaseDraftItem {
  item_type: InventoryItemType
  reference_id: string
  item_name: string
  unit: string
  current_stock: number
  qty: number
  unit_cost: number
}

export interface StockWasteEntryRow {
  id: string
  branch_id: string
  waste_date: string
  reason: WasteReason
  notes: string | null
  created_by: string
  created_at: string
}

export interface StockWasteItemRow {
  id: string
  waste_entry_id: string
  branch_id: string
  item_type: InventoryItemType
  reference_id: string
  item_name: string
  unit: string
  qty: number
  item_note: string | null
  created_at: string
}

export interface StockWasteDraftItem {
  item_type: InventoryItemType
  reference_id: string
  item_name: string
  unit: string
  current_stock: number
  qty: number
  item_note: string
}
