import { computed, type Ref } from 'vue'
import type { CommissionKind, PosCartItem, StaffOption } from '@/types/pos'

/** Ubah ke true jika 22 item hotel juga ingin otomatis menampilkan kotak komisi. */
export const AUTO_OPEN_HOTEL_COMMISSION = false

// Tanpa \b di belakang "ongkir" supaya "Ongkir3" tetap tertangkap.
const ONGKIR_PREFIX_RE = /\bongkir/i
// Pakai \b utuh supaya "Antartic" pada makanan anjing tidak ikut tertangkap.
const TRANSPORT_WORD_RE = /\b(transport|delivery|kurir|jemput|antar)\b/i

const DOCTOR_ROLE_RE = /(dokter|drh|klinik|vet)/i
const ONGKIR_ROLE_RE = /(ongkir|kurir|driver|antar|delivery)/i
const GROOM_ROLE_RE = /groom/i

export const clampNumber = (val: number, min: number, max?: number): number => {
  const safe = Number.isFinite(val) ? val : 0
  if (max !== undefined) return Math.min(max, Math.max(min, safe))
  return Math.max(min, safe)
}

export const isOngkirItemName = (description: string): boolean => {
  const text = (description || '').trim()
  if (!text) return false
  return ONGKIR_PREFIX_RE.test(text) || TRANSPORT_WORD_RE.test(text)
}

export const detectCommissionKind = (
  itemType: string,
  description: string,
  serviceCategory?: string | null
): CommissionKind => {
  // Dicek pertama agar 3 item ongkir berkategori "clinic" tetap masuk jalur ongkir.
  if (isOngkirItemName(description)) return 'ongkir'
  if (itemType === 'service') {
    const cat = (serviceCategory || '').toLowerCase().trim()
    if (cat === 'grooming') return 'grooming'
    if (cat === 'clinic') return 'clinic'
    if (cat === 'hotel') return 'hotel'
  }
  return 'manual'
}

export const shouldAutoOpenCommission = (kind: CommissionKind): boolean => {
  if (kind === 'ongkir' || kind === 'grooming' || kind === 'clinic') return true
  if (kind === 'hotel') return AUTO_OPEN_HOTEL_COMMISSION
  return false
}

export const getCommissionKindMeta = (kind: CommissionKind) => {
  switch (kind) {
    case 'ongkir':
      return {
        label: 'Ongkir',
        badgeClass: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
        placeholder: '-- Pilih Staf Ongkir (Opsional) --',
        hint: 'Belum pilih staf ongkir (opsional, tidak menghalangi bayar).',
      }
    case 'grooming':
      return {
        label: 'Grooming',
        badgeClass: 'bg-violet-500/15 text-violet-700 dark:text-violet-300',
        placeholder: '-- Pilih Groomer / Staf (Opsional) --',
        hint: 'Belum pilih groomer/staf (opsional, tidak menghalangi bayar).',
      }
    case 'clinic':
      return {
        label: 'Dokter',
        badgeClass: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
        placeholder: '-- Pilih Dokter / Staf (Opsional) --',
        hint: 'Belum pilih dokter/staf (opsional, tidak menghalangi bayar).',
      }
    case 'hotel':
      return {
        label: 'Hotel',
        badgeClass: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
        placeholder: '-- Pilih Staf Hotel (Opsional) --',
        hint: 'Belum pilih staf hotel (opsional, tidak menghalangi bayar).',
      }
    default:
      return {
        label: '',
        badgeClass: '',
        placeholder: '-- Pilih Staf Komisi --',
        hint: '',
      }
  }
}

export const sortStaffForCommissionKind = (
  staffList: StaffOption[],
  kind: CommissionKind
): StaffOption[] => {
  const rank = (s: StaffOption): number => {
    const r = (s.role || '').toLowerCase()
    if (kind === 'clinic') return DOCTOR_ROLE_RE.test(r) ? 0 : 1
    if (kind === 'ongkir') return ONGKIR_ROLE_RE.test(r) ? 0 : DOCTOR_ROLE_RE.test(r) ? 2 : 1
    if (kind === 'grooming') return GROOM_ROLE_RE.test(r) ? 0 : DOCTOR_ROLE_RE.test(r) ? 2 : 1
    return 1
  }
  return [...staffList].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name))
}

export function usePosCommission(employees: Ref<StaffOption[]>, cart: Ref<PosCartItem[]>) {
  const activeStaff = computed(() =>
    employees.value.filter((e) => e.is_active !== false)
  )

  const resolveKind = (item: PosCartItem): CommissionKind =>
    item.commission_kind ?? detectCommissionKind(item.item_type, item.description, item.service_category)

  const recalcCommission = (item: PosCartItem) => {
    if (!item.commission_mode) item.commission_mode = 'percent'
    if (!item.staff_id) {
      item.commission_amount = 0
      return
    }
    if (item.commission_mode === 'nominal') {
      const amt = Math.round(clampNumber(Number(item.commission_amount || 0), 0))
      item.commission_amount = amt
      item.commission_rate = item.subtotal > 0 ? Math.round((amt / item.subtotal) * 10000) / 100 : 0
      return
    }
    const rate = Math.round(clampNumber(Number(item.commission_rate || 0), 0, 100) * 100) / 100
    item.commission_rate = rate
    item.commission_amount = Math.round(item.subtotal * (rate / 100))
  }

  const setItemStaff = (item: PosCartItem, staffId: string | null) => {
    item.staff_id = staffId || null
    recalcCommission(item)
  }

  const setItemCommissionRate = (item: PosCartItem, rawRate: number) => {
    item.commission_mode = 'percent'
    const rate = Number.isFinite(rawRate) ? clampNumber(rawRate, 0, 100) : 0
    item.commission_rate = rate
    item.commission_amount = item.staff_id ? Math.round(item.subtotal * (rate / 100)) : 0
  }

  const setItemCommissionAmount = (item: PosCartItem, rawAmount: number) => {
    item.commission_mode = 'nominal'
    const amt = Number.isFinite(rawAmount) ? Math.round(clampNumber(rawAmount, 0)) : 0
    item.commission_amount = amt
    item.commission_rate = item.subtotal > 0 ? Math.round((amt / item.subtotal) * 10000) / 100 : 0
  }

  const enableItemCommission = (item: PosCartItem) => {
    item.show_commission = true
    if (!item.commission_mode) {
      item.commission_mode = 'percent'
      item.commission_rate = 0
    }
  }

  const disableItemCommission = (item: PosCartItem) => {
    item.show_commission = false
    item.staff_id = null
    item.commission_mode = 'percent'
    item.commission_rate = 0
    item.commission_amount = 0
  }

  const prepareNewCartItem = (
    item: Omit<PosCartItem, 'qty' | 'subtotal'>,
    defaultQty = 1
  ): PosCartItem => {
    const kind = detectCommissionKind(item.item_type, item.description, item.service_category)
    const autoOpen = shouldAutoOpenCommission(kind)
    const newItem: PosCartItem = {
      ...item,
      qty: defaultQty,
      subtotal: defaultQty * item.unit_price,
      service_category: item.service_category ?? null,
      commission_kind: kind,
      is_grooming: kind === 'grooming',
      show_commission: autoOpen || Boolean(item.staff_id),
      commission_mode: item.commission_mode ?? 'percent',
      staff_id: item.staff_id ?? null,
      commission_rate: item.commission_rate ?? 0,
      commission_amount: 0,
    }
    recalcCommission(newItem)
    return newItem
  }

  const prepareLoadedCartItem = (rawItem: any, serviceCategory?: string | null): PosCartItem => {
    const itemType = rawItem.item_type as PosCartItem['item_type']
    const qtyVal = Number(rawItem.qty)
    const priceVal = Number(rawItem.unit_price)
    const subVal = Number(rawItem.subtotal ?? qtyVal * priceVal)
    const staffId = rawItem.staff_id ?? null
    const loadedRate = Number(rawItem.commission_rate || 0)
    const loadedAmt = Number(rawItem.commission_amount || 0)
    const kind = detectCommissionKind(itemType, rawItem.description || '', serviceCategory)
    const autoOpen = shouldAutoOpenCommission(kind)

    return {
      item_type: itemType,
      reference_id: rawItem.reference_id,
      description: rawItem.description,
      unit: itemType === 'service' ? 'service' : itemType === 'medicine' ? 'ml' : 'pcs',
      qty: qtyVal,
      unit_price: priceVal,
      subtotal: subVal,
      service_category: serviceCategory ?? null,
      commission_kind: kind,
      is_grooming: kind === 'grooming',
      show_commission: autoOpen || Boolean(staffId) || loadedAmt > 0 || loadedRate > 0,
      commission_mode: staffId && loadedRate === 0 && loadedAmt > 0 ? 'nominal' : 'percent',
      staff_id: staffId,
      commission_rate: staffId ? loadedRate : 0,
      commission_amount: staffId ? loadedAmt : 0,
    }
  }

  const buildCommissionPayload = (item: PosCartItem) => {
    const hasStaff = Boolean(item.staff_id)
    let commRate = 0
    let commAmount = 0
    if (hasStaff) {
      if (item.commission_mode === 'nominal') {
        commAmount = Math.round(clampNumber(Number(item.commission_amount || 0), 0))
        commRate = item.subtotal > 0 ? Math.round((commAmount / item.subtotal) * 10000) / 100 : 0
      } else {
        commRate = Math.round(clampNumber(Number(item.commission_rate || 0), 0, 100) * 100) / 100
        commAmount = Math.round(item.subtotal * (commRate / 100))
      }
    }
    item.commission_rate = hasStaff ? commRate : (Number.isFinite(Number(item.commission_rate)) ? Number(item.commission_rate) : 0)
    item.commission_amount = commAmount
    return {
      staff_id: hasStaff ? item.staff_id : null,
      commission_rate: commRate,
      commission_amount: commAmount,
    }
  }

  const totalCommission = computed(() =>
    cart.value.reduce((sum, item) => sum + (item.staff_id ? Number(item.commission_amount || 0) : 0), 0)
  )

  const unassignedAutoCommissionCount = computed(() =>
    cart.value.filter((item) => shouldAutoOpenCommission(resolveKind(item)) && !item.staff_id).length
  )

  return {
    activeStaff,
    totalCommission,
    unassignedAutoCommissionCount,
    recalcCommission,
    setItemStaff,
    setItemCommissionRate,
    setItemCommissionAmount,
    enableItemCommission,
    disableItemCommission,
    prepareNewCartItem,
    prepareLoadedCartItem,
    buildCommissionPayload,
  }
}