export interface RetailProduct {
  barcode?: string | null
  id: string
  sku: string | null
  name: string
  category: string
  unit: string
  current_stock: number
  min_stock: number
  cost_price: number
  selling_price: number
  is_active: boolean
  created_at: string
}

export interface ClinicMedicine {
  barcode?: string | null
  id: string
  name: string
  base_unit: string
  current_stock: number
  min_stock: number
  unit_price: number
  expiry_date: string | null
  created_at: string
}

export interface ServiceItem {
  id: string
  category: 'clinic' | 'grooming' | 'hotel'
  name: string
  price: number
  is_active: boolean
  created_at: string
}

export type InvoiceItemType = 'service' | 'medicine' | 'retail'

export interface CartItem {
  item_type: InvoiceItemType
  reference_id: string
  description: string
  unit: string
  qty: number
  unit_price: number
  subtotal: number
}

export interface Invoice {
  id: string
  owner_id: string | null
  visit_id: string | null
  customer_name: string | null
  total_amount: number
  status: 'draft' | 'unpaid' | 'paid' | 'void'
  payment_method: string | null
  paid_at: string | null
  created_by: string | null
  created_at: string
}

export type {
  ClinicQueueRow,
  MedicalVisitRow,
  PetProblemRow,
  VisitVitalsRow,
  VisitSoapRow,
  VisitAddendumRow,
  VisitItemRow,
  VisitPrescriptionRow,
  InformedConsentRow,
  PetVaccinationRow,
  VisitAttachmentRow,
  SendVisitToBillingResult,
} from '@/types/medical'

