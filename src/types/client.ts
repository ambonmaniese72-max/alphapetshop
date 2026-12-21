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

export interface PetRow {
  id: string
  branch_id?: string
  owner_id: string
  name: string
  species: string
  breed: string | null
  gender: string | null
  age: string | null
  created_at: string
}

export interface OwnerPayload {
  name: string
  phone_wa: string | null
  customer_group: string | null
  address: string | null
  notes: string | null
}

export interface PetPayload {
  owner_id: string
  name: string
  species: string
  breed: string | null
  gender: string | null
  age: string | null
}

export const GROUP_PRESETS = [
  'GROOMING ALPHA',
  'KLINIK',
  'PET HOTEL',
  'VIP',
  'RESELLER',
]