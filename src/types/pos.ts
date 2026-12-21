import type { CartItem, Invoice } from '@/types/database'

export type CatalogTab = 'retail' | 'medicine' | 'service'

export type CommissionKind = 'ongkir' | 'grooming' | 'clinic' | 'hotel' | 'manual'

export type CommissionMode = 'percent' | 'nominal'

export interface StaffOption {
  id: string
  branch_id?: string
  name: string
  role: string
  is_active?: boolean
}

export interface OwnerRow {
  id: string
  branch_id?: string
  name: string
  phone_wa: string | null
  customer_group: string | null
  address: string | null
  notes: string | null
  created_at: string
}

export interface PetOption {
  id: string
  branch_id?: string
  owner_id: string
  name: string
  species: string
}

export interface PendingInvoice extends Omit<Invoice, 'status' | 'branch_id'> {
  branch_id?: string
  status: 'draft' | 'unpaid' | 'partial'
  paid_amount?: number
  balance_due?: number
}

export interface PosCartItem extends CartItem {
  service_category?: string | null
  commission_kind?: CommissionKind
  is_grooming?: boolean
  staff_id?: string | null
  commission_rate?: number
  commission_amount?: number
  commission_mode?: CommissionMode
  show_commission?: boolean
}

export interface QuickOwnerPayload {
  name: string
  phone_wa: string
  customer_group: string
  address: string
  notes: string
  addPet: boolean
  petName: string
  petSpecies: string
  petGender: string
}
