<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { supabase } from '@/lib/supabase'
import type { RetailProduct, ClinicMedicine, ServiceItem, CartItem, Invoice } from '@/types/database'
import ReceiptModal, { type CompletedInvoice } from '@/components/billing/ReceiptModal.vue'
import CashierShiftModal, { type CashierShift } from '@/components/billing/CashierShiftModal.vue'
import BarcodeScannerModal from '@/components/common/BarcodeScannerModal.vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import {
  Search,
  Plus,
  Minus,
  Trash2,
  X,
  ReceiptText,
  PauseCircle,
  Package,
  Pill,
  Scissors,
  Clock,
  Users,
  UserPlus,
  Check,
  PawPrint,
  Wallet,
  ScanBarcode,
} from 'lucide-vue-next'

type CatalogTab = 'retail' | 'medicine' | 'service'

interface StaffOption {
  id: string
  name: string
  role: string
}

interface OwnerRow {
  id: string
  name: string
  phone_wa: string | null
  customer_group: string | null
  address: string | null
  notes: string | null
  created_at: string
}

interface PetOption {
  id: string
  owner_id: string
  name: string
  species: string
}

interface PendingInvoice extends Omit<Invoice, 'status'> {
  status: 'draft' | 'unpaid' | 'partial'
  paid_amount?: number
  balance_due?: number
}

interface PosCartItem extends CartItem {
  is_grooming?: boolean
  staff_id?: string | null
  commission_rate?: number
  commission_amount?: number
  commission_mode?: 'percent' | 'nominal'
  show_commission?: boolean
}

const PAGE_SIZE = 24
const GROUP_PRESETS = ['GROOMING ALPHA', 'KLINIK', 'PET HOTEL', 'VIP', 'RESELLER']
const route = useRoute()

const catalogTab = ref<CatalogTab>('retail')
const searchQuery = ref('')
const visibleCount = ref(PAGE_SIZE)
const loading = ref(false)
const saving = ref(false)
const errorMsg = ref<string | null>(null)
const successMsg = ref<string | null>(null)
let successTimer: ReturnType<typeof setTimeout> | null = null

const retailProducts = ref<RetailProduct[]>([])
const clinicMedicines = ref<ClinicMedicine[]>([])
const services = ref<ServiceItem[]>([])
const unpaidInvoices = ref<PendingInvoice[]>([])
const employees = ref<StaffOption[]>([])
const owners = ref<OwnerRow[]>([])
const pets = ref<PetOption[]>([])

// Cart & checkout state
const activeDraftId = ref<string | null>(null)
const activeDraftVisitId = ref<string | null>(null)
const activeDraftStatus = ref<'draft' | 'unpaid' | 'partial' | null>(null)
const activeDraftPaidAmount = ref<number>(0)
const selectedOwnerId = ref<string | null>(null)
const customerName = ref('')
const customerPhone = ref('')
const cart = ref<PosCartItem[]>([])
const discountType = ref<'amount' | 'percent'>('amount')
const discountValue = ref<number>(0)
const paymentMode = ref<'full' | 'deposit'>('full')
const depositAmount = ref<number>(0)
const depositNotes = ref<string>('')
const paymentMethod = ref<'cash' | 'qris' | 'transfer' | 'card'>('cash')
const amountReceived = ref<number>(0)
const completedInvoice = ref<CompletedInvoice | null>(null)
const activeShift = ref<CashierShift | null>(null)
const showShiftModal = ref(false)
const showScannerModal = ref(false)
const scanStatusMsg = ref<string | null>(null)
const scanStatusType = ref<'success' | 'warning' | 'error' | null>(null)

// Customer picker & quick-add state
const showCustomerModal = ref(false)
const showQuickOwnerModal = ref(false)
const savingOwner = ref(false)
const customerSearch = ref('')
const customerGroupFilter = ref<string>('__all__')
const quickAddPet = ref(false)
const quickOwnerForm = ref({
  name: '',
  phone_wa: '',
  customer_group: '',
  address: '',
  notes: '',
})
const quickPetForm = ref({
  name: '',
  species: 'Cat',
  gender: 'Male',
})

const showSuccess = (msg: string) => {
  successMsg.value = msg
  if (successTimer) clearTimeout(successTimer)
  successTimer = setTimeout(() => {
    successMsg.value = null
  }, 4000)
}

watch([catalogTab, searchQuery], () => {
  visibleCount.value = PAGE_SIZE
})

const formatIDR = (val: number) =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(val || 0)

const safeStock = (val: number) => Math.max(0, Number(val || 0))

const normalizePhone = (val: string | null | undefined) =>
  (val || '').replace(/\D/g, '').replace(/^62/, '0')

const groomers = computed(() => {
  const active = employees.value.filter((e) => (e as any).is_active !== false)
  const onlyGroomers = active.filter((e) => (e.role || '').toLowerCase().includes('groom'))
  return onlyGroomers.length > 0 ? onlyGroomers : active
})

const selectedOwner = computed(() =>
  selectedOwnerId.value ? owners.value.find((o) => o.id === selectedOwnerId.value) ?? null : null
)

const getOwnerPets = (ownerId: string) => pets.value.filter((p) => p.owner_id === ownerId)

const allCustomerGroups = computed(() => {
  const seen = new Map<string, string>()
  for (const o of owners.value) {
    const g = (o.customer_group || '').trim()
    if (!g) continue
    const key = g.toLowerCase()
    if (!seen.has(key)) seen.set(key, g)
  }
  return Array.from(seen.values()).sort((a, b) => a.localeCompare(b, 'id'))
})

const groupChipOptions = computed(() => {
  const seen = new Map<string, string>()
  for (const g of [...GROUP_PRESETS, ...allCustomerGroups.value]) {
    const trimmed = g.trim()
    if (!trimmed) continue
    const key = trimmed.toLowerCase()
    if (!seen.has(key)) seen.set(key, trimmed)
  }
  return Array.from(seen.values())
})

const filteredOwners = computed(() => {
  const q = customerSearch.value.toLowerCase().trim()
  return owners.value.filter((o) => {
    const groupVal = (o.customer_group || '').trim()
    if (customerGroupFilter.value === '__none__' && groupVal !== '') return false
    if (
      customerGroupFilter.value !== '__all__' &&
      customerGroupFilter.value !== '__none__' &&
      groupVal.toLowerCase() !== customerGroupFilter.value.toLowerCase()
    ) {
      return false
    }
    if (!q) return true
    const ownerMatch =
      o.name.toLowerCase().includes(q) ||
      (o.phone_wa ?? '').toLowerCase().includes(q) ||
      groupVal.toLowerCase().includes(q)
    const petMatch = getOwnerPets(o.id).some((p) => p.name.toLowerCase().includes(q))
    return ownerMatch || petMatch
  })
})

const duplicatePhoneOwner = computed(() => {
  const norm = normalizePhone(quickOwnerForm.value.phone_wa)
  if (norm.length < 8) return null
  return owners.value.find((o) => normalizePhone(o.phone_wa) === norm) ?? null
})

const fetchAll = async () => {
  loading.value = true
  const errs: string[] = []
  try {
    const [rRes, mRes, sRes, invRes, empRes, shiftRes, ownerRes, petRes] = await Promise.all([
      supabase.from('retail_products').select('*').eq('is_active', true).order('name'),
      supabase.from('clinic_medicines').select('*').order('name'),
      supabase.from('services').select('*').eq('is_active', true).order('name'),
      supabase.from('invoices').select('*').in('status', ['draft', 'unpaid', 'partial']).order('created_at', { ascending: false }),
      supabase.from('employees').select('id, name, role').eq('is_active', true).order('name'),
      supabase.from('cashier_shifts').select('*').eq('status', 'open').order('opened_at', { ascending: false }).limit(1).maybeSingle(),
      supabase.from('owners').select('*').order('name'),
      supabase.from('pets').select('id, owner_id, name, species').order('name'),
    ])

    if (rRes.error) errs.push(`Produk retail: ${rRes.error.message}`)
    else retailProducts.value = (rRes.data ?? []) as RetailProduct[]

    if (mRes.error) errs.push(`Obat klinik: ${mRes.error.message}`)
    else clinicMedicines.value = (mRes.data ?? []) as ClinicMedicine[]

    if (sRes.error) errs.push(`Jasa: ${sRes.error.message}`)
    else services.value = (sRes.data ?? []) as ServiceItem[]

    if (invRes.error) errs.push(`Tagihan aktif/DP: ${invRes.error.message}`)
    else unpaidInvoices.value = (invRes.data ?? []) as PendingInvoice[]

    if (empRes.error) errs.push(`Karyawan: ${empRes.error.message}`)
    else employees.value = (empRes.data ?? []) as StaffOption[]

    if (shiftRes.error) errs.push(`Shift kasir: ${shiftRes.error.message}`)
    else activeShift.value = (shiftRes.data as CashierShift | null) ?? null

    if (ownerRes.error) errs.push(`Pelanggan: ${ownerRes.error.message}`)
    else owners.value = (ownerRes.data ?? []) as OwnerRow[]

    if (petRes.error) errs.push(`Data hewan: ${petRes.error.message}`)
    else pets.value = (petRes.data ?? []) as PetOption[]

    if (errs.length > 0) errorMsg.value = errs.join(' | ')

    const queryInvId = route.query.invoice_id as string | undefined
    if (queryInvId && !activeDraftId.value) {
      const target = unpaidInvoices.value.find((i) => i.id === queryInvId)
      if (target) await loadDraftInvoice(target)
    }
  } catch (err: any) {
    errorMsg.value = err.message || 'Gagal memuat katalog POS'
  } finally {
    loading.value = false
  }
}

const filteredRetail = computed(() => {
  const q = searchQuery.value.toLowerCase().trim()
  return q
    ? retailProducts.value.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          (p.sku ?? '').toLowerCase().includes(q) ||
          ((p as any).barcode ?? '').toLowerCase().includes(q)
      )
    : retailProducts.value
})
const filteredMedicines = computed(() => {
  const q = searchQuery.value.toLowerCase().trim()
  return q
    ? clinicMedicines.value.filter(
        (m) => m.name.toLowerCase().includes(q) || ((m as any).barcode ?? '').toLowerCase().includes(q)
      )
    : clinicMedicines.value
})
const filteredServices = computed(() => {
  const q = searchQuery.value.toLowerCase().trim()
  return q ? services.value.filter((s) => s.name.toLowerCase().includes(q)) : services.value
})

const pagedRetail = computed(() => filteredRetail.value.slice(0, visibleCount.value))
const pagedMedicines = computed(() => filteredMedicines.value.slice(0, visibleCount.value))
const pagedServices = computed(() => filteredServices.value.slice(0, visibleCount.value))

const activeTotalCount = computed(() => {
  if (catalogTab.value === 'retail') return filteredRetail.value.length
  if (catalogTab.value === 'medicine') return filteredMedicines.value.length
  return filteredServices.value.length
})

const hasMore = computed(() => visibleCount.value < activeTotalCount.value)

const activeStaff = computed(() =>
  employees.value.filter((e) => (e as any).is_active !== false)
)

const clampNumber = (val: number, min: number, max?: number) => {
  const safe = Number.isFinite(val) ? val : 0
  if (max !== undefined) return Math.min(max, Math.max(min, safe))
  return Math.max(min, safe)
}

const recalcCommission = (item: PosCartItem) => {
  if (item.is_grooming && item.commission_mode === undefined) {
    item.commission_mode = 'percent'
    if (!item.commission_rate) item.commission_rate = 5
  }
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
  item.commission_mode = 'percent'
  const rate = Math.round(clampNumber(Number(item.commission_rate || 0), 0, 100) * 100) / 100
  item.commission_rate = rate
  item.commission_amount = Math.round(item.subtotal * (rate / 100))
}

const onCommissionRateChange = (item: PosCartItem) => {
  item.commission_mode = 'percent'
  const raw = Number(item.commission_rate)
  const rate = Number.isFinite(raw) ? clampNumber(raw, 0, 100) : 0
  item.commission_amount = item.staff_id ? Math.round(item.subtotal * (rate / 100)) : 0
}

const onCommissionAmountChange = (item: PosCartItem) => {
  item.commission_mode = 'nominal'
  const raw = Number(item.commission_amount)
  const amt = Number.isFinite(raw) ? Math.round(clampNumber(raw, 0)) : 0
  item.commission_rate = item.subtotal > 0 ? Math.round((amt / item.subtotal) * 10000) / 100 : 0
}

const enableItemCommission = (item: PosCartItem) => {
  item.show_commission = true
  if (item.commission_mode === undefined) {
    item.commission_mode = 'percent'
    item.commission_rate = 0
  }
}

const addToCart = (item: Omit<PosCartItem, 'qty' | 'subtotal'>, defaultQty = 1) => {
  const existing = cart.value.find((c) => c.item_type === item.item_type && c.reference_id === item.reference_id)
  if (existing) {
    existing.qty = Number((existing.qty + defaultQty).toFixed(2))
    existing.subtotal = existing.qty * existing.unit_price
    recalcCommission(existing)
  } else {
    const newItem: PosCartItem = {
      ...item,
      qty: defaultQty,
      subtotal: defaultQty * item.unit_price,
      staff_id: item.staff_id ?? null,
      commission_rate: 0,
      commission_amount: 0,
    }
    recalcCommission(newItem)
    cart.value.push(newItem)
  }
}

const updateQty = (index: number, newQty: number) => {
  const item = cart.value[index]
  if (!item) return
  if (newQty <= 0) return cart.value.splice(index, 1)
  item.qty = Number(newQty.toFixed(2))
  item.subtotal = item.qty * item.unit_price
  recalcCommission(item)
}

const handleBarcodeDetected = (rawCode: string) => {
  const code = rawCode.trim()
  if (!code) return
  const lower = code.toLowerCase()

  const retailMatch = retailProducts.value.find(
    (p) => ((p as any).barcode ?? '').trim().toLowerCase() === lower
  ) ?? retailProducts.value.find(
    (p) => (p.sku ?? '').trim().toLowerCase() === lower && p.sku
  )

  if (retailMatch) {
    addToCart(
      {
        item_type: 'retail',
        reference_id: retailMatch.id,
        description: retailMatch.name,
        unit: retailMatch.unit,
        unit_price: retailMatch.selling_price,
      },
      1
    )
    const inCart = cart.value.find((c) => c.item_type === 'retail' && c.reference_id === retailMatch.id)
    const msg = `Ditambahkan: ${retailMatch.name} (Qty ${inCart?.qty ?? 1} ${retailMatch.unit})`
    scanStatusType.value = 'success'
    scanStatusMsg.value = msg
    showSuccess(msg)
    return
  }

  const medMatch = clinicMedicines.value.find(
    (m) => ((m as any).barcode ?? '').trim().toLowerCase() === lower
  )
  if (medMatch) {
    addToCart(
      {
        item_type: 'medicine',
        reference_id: medMatch.id,
        description: medMatch.name,
        unit: medMatch.base_unit,
        unit_price: medMatch.unit_price,
      },
      0.5
    )
    const inCart = cart.value.find((c) => c.item_type === 'medicine' && c.reference_id === medMatch.id)
    const msg = `Ditambahkan: ${medMatch.name} (Qty ${inCart?.qty ?? 0.5} ${medMatch.base_unit})`
    scanStatusType.value = 'success'
    scanStatusMsg.value = msg
    showSuccess(msg)
    return
  }

  const errTxt = `Barcode "${code}" belum terdaftar di katalog.`
  scanStatusType.value = 'error'
  scanStatusMsg.value = errTxt
  errorMsg.value = errTxt
}

const handlePosSearchEnter = () => {
  const q = searchQuery.value.trim()
  if (!q) return
  const lower = q.toLowerCase()
  const exactExists =
    retailProducts.value.some(
      (p) => ((p as any).barcode ?? '').trim().toLowerCase() === lower || (p.sku ?? '').trim().toLowerCase() === lower
    ) ||
    clinicMedicines.value.some((m) => ((m as any).barcode ?? '').trim().toLowerCase() === lower)
  if (exactExists) {
    handleBarcodeDetected(q)
    searchQuery.value = ''
  }
}

const selectOwner = (owner: OwnerRow) => {
  selectedOwnerId.value = owner.id
  customerName.value = owner.name
  customerPhone.value = owner.phone_wa || ''
  showCustomerModal.value = false
  showQuickOwnerModal.value = false
}

const clearSelectedOwner = () => {
  if (activeDraftPaidAmount.value > 0) {
    errorMsg.value = 'Pelanggan pada invoice DP aktif tidak dapat dilepas.'
    return
  }
  selectedOwnerId.value = null
  customerName.value = ''
  customerPhone.value = ''
}

const openCustomerPicker = () => {
  customerSearch.value = ''
  showCustomerModal.value = true
}

const openQuickAddOwner = (prefillFromSearch = false) => {
  const raw = prefillFromSearch ? customerSearch.value.trim() : ''
  const looksLikePhone = raw.length >= 6 && /^[\d\s+\-]+$/.test(raw)
  quickOwnerForm.value = {
    name: raw && !looksLikePhone ? raw : '',
    phone_wa: looksLikePhone ? raw : '',
    customer_group:
      customerGroupFilter.value !== '__all__' && customerGroupFilter.value !== '__none__'
        ? customerGroupFilter.value
        : '',
    address: '',
    notes: '',
  }
  quickAddPet.value = false
  quickPetForm.value = { name: '', species: 'Cat', gender: 'Male' }
  showCustomerModal.value = false
  showQuickOwnerModal.value = true
}

const saveQuickOwner = async () => {
  const name = quickOwnerForm.value.name.trim()
  if (!name) {
    errorMsg.value = 'Nama pelanggan wajib diisi.'
    return
  }

  savingOwner.value = true
  errorMsg.value = null
  try {
    const { data: newOwner, error: ownerErr } = await supabase
      .from('owners')
      .insert({
        name,
        phone_wa: quickOwnerForm.value.phone_wa.trim() || null,
        customer_group: quickOwnerForm.value.customer_group.trim() || null,
        address: quickOwnerForm.value.address.trim() || null,
        notes: quickOwnerForm.value.notes.trim() || null,
      })
      .select('*')
      .single()

    if (ownerErr) throw ownerErr
    const createdOwner = newOwner as OwnerRow
    owners.value = [...owners.value, createdOwner].sort((a, b) => a.name.localeCompare(b.name, 'id'))
    selectOwner(createdOwner)

    let petWarn = ''
    if (quickAddPet.value && quickPetForm.value.name.trim()) {
      const { data: newPet, error: petErr } = await supabase
        .from('pets')
        .insert({
          owner_id: createdOwner.id,
          name: quickPetForm.value.name.trim(),
          species: quickPetForm.value.species,
          breed: null,
          gender: quickPetForm.value.gender || 'Male',
          age: null,
        })
        .select('id, owner_id, name, species')
        .single()

      if (petErr) {
        petWarn = `Pelanggan tersimpan, tapi gagal menambah hewan: ${petErr.message}`
      } else if (newPet) {
        pets.value = [...pets.value, newPet as PetOption].sort((a, b) => a.name.localeCompare(b.name, 'id'))
      }
    }

    if (petWarn) errorMsg.value = petWarn
    else showSuccess(`Pelanggan "${createdOwner.name}" ditambahkan & dipilih.`)
  } catch (err: any) {
    errorMsg.value = err.message || 'Gagal menambah pelanggan baru'
  } finally {
    savingOwner.value = false
  }
}

const resetCart = () => {
  activeDraftId.value = null
  activeDraftVisitId.value = null
  activeDraftStatus.value = null
  activeDraftPaidAmount.value = 0
  cart.value = []
  selectedOwnerId.value = null
  customerName.value = ''
  customerPhone.value = ''
  discountValue.value = 0
  paymentMode.value = 'full'
  depositAmount.value = 0
  depositNotes.value = ''
  amountReceived.value = 0
}

const loadDraftInvoice = async (inv: PendingInvoice) => {
  errorMsg.value = null
  try {
    const { data: items, error } = await supabase.from('invoice_items').select('*').eq('invoice_id', inv.id)
    if (error) throw error
    activeDraftId.value = inv.id
    activeDraftVisitId.value = inv.visit_id ?? null
    activeDraftStatus.value = inv.status
    activeDraftPaidAmount.value = Math.max(0, Number(inv.paid_amount ?? 0))
    selectedOwnerId.value = inv.owner_id ?? null
    const matchedOwner = inv.owner_id ? owners.value.find((o) => o.id === inv.owner_id) ?? null : null
    customerName.value = inv.customer_name || matchedOwner?.name || ''
    customerPhone.value = matchedOwner?.phone_wa || ''
    discountValue.value = 0
    paymentMode.value = 'full'
    depositAmount.value = 0
    depositNotes.value = ''
    amountReceived.value = 0
    cart.value = (items ?? []).map((it: any) => {
      const matchedSvc = it.item_type === 'service'
        ? services.value.find((s) => s.id === it.reference_id)
        : undefined
      const isGrooming = Boolean(it.staff_id) || (matchedSvc?.category || '').toLowerCase() === 'grooming'
      const qtyVal = Number(it.qty)
      const priceVal = Number(it.unit_price)
      const subVal = Number(it.subtotal ?? qtyVal * priceVal)
      const staffId = it.staff_id ?? null
      const loadedRate = Number(it.commission_rate || 0)
      const loadedAmt = Number(it.commission_amount || 0)
      return {
        item_type: it.item_type,
        reference_id: it.reference_id,
        description: it.description,
        unit: it.item_type === 'service' ? 'service' : it.item_type === 'medicine' ? 'ml' : 'pcs',
        qty: qtyVal,
        unit_price: priceVal,
        subtotal: subVal,
        is_grooming: isGrooming,
        show_commission: isGrooming || Boolean(staffId) || loadedAmt > 0 || loadedRate > 0,
        commission_mode: staffId && loadedRate === 0 && loadedAmt > 0 ? 'nominal' : 'percent',
        staff_id: staffId,
        commission_rate: staffId ? loadedRate : (isGrooming ? 5 : 0),
        commission_amount: staffId ? loadedAmt : 0,
      }
    })
  } catch (err: any) {
    errorMsg.value = err.message || 'Gagal memuat tagihan'
  }
}

const cartSubtotal = computed(() => cart.value.reduce((sum, item) => sum + item.subtotal, 0))
const discountTotal = computed(() => {
  if (discountValue.value <= 0) return 0
  if (discountType.value === 'percent') return Math.min(cartSubtotal.value, Math.round((cartSubtotal.value * discountValue.value) / 100))
  return Math.min(cartSubtotal.value, discountValue.value)
})
const cartTotal = computed(() => Math.max(0, cartSubtotal.value - discountTotal.value))
const isOverpaid = computed(() => activeDraftPaidAmount.value > cartTotal.value)
const remainingDue = computed(() => Math.max(0, cartTotal.value - activeDraftPaidAmount.value))

const effectivePaymentAmount = computed(() => {
  if (paymentMode.value === 'deposit') return Math.max(0, Number(depositAmount.value || 0))
  return remainingDue.value
})

const projectedRemainingBalance = computed(() =>
  Math.max(0, remainingDue.value - effectivePaymentAmount.value)
)

const cashChange = computed(() =>
  paymentMethod.value === 'cash' ? Math.max(0, amountReceived.value - effectivePaymentAmount.value) : 0
)

const missingGroomerItems = computed(() =>
  cart.value.filter((item) => item.is_grooming && !item.staff_id)
)

const totalCommission = computed(() =>
  cart.value.reduce((sum, item) => sum + (item.staff_id ? Number(item.commission_amount || 0) : 0), 0)
)

const primaryActionLabel = computed(() => {
  if (saving.value) return 'Memproses...'
  if (paymentMode.value === 'deposit') return activeDraftPaidAmount.value > 0 ? 'Simpan DP Tambahan' : 'Simpan DP'
  if (activeDraftPaidAmount.value > 0) return remainingDue.value === 0 ? 'Selesaikan Tagihan' : 'Lunasi Sisa'
  return 'Bayar Lunas'
})

const setDepositPreset = (preset: '25' | '50' | '50000' | '100000') => {
  const base = remainingDue.value
  if (base <= 1) return
  if (preset === '25') depositAmount.value = Math.min(base - 1, Math.round(base * 0.25))
  else if (preset === '50') depositAmount.value = Math.min(base - 1, Math.round(base * 0.5))
  else depositAmount.value = Math.min(base - 1, Number(preset))
}

const saveInvoice = async (action: 'draft' | 'pay') => {
  if (cart.value.length === 0) return

  const cashierName = activeShift.value?.opened_by || 'cashier'
  const resolvedName = customerName.value.trim() || selectedOwner.value?.name || 'Walk-in Customer'
  const prevPaid = activeDraftPaidAmount.value
  const currentDraftId = activeDraftId.value
  const itemsPayload = cart.value.map((item) => {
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
    item.commission_rate = hasStaff ? commRate : (item.commission_rate ?? 0)
    item.commission_amount = commAmount
    return {
      item_type: item.item_type,
      reference_id: item.reference_id,
      description: item.description,
      qty: item.qty,
      unit_price: item.unit_price,
      subtotal: item.subtotal,
      staff_id: hasStaff ? item.staff_id : null,
      commission_rate: commRate,
      commission_amount: commAmount,
    }
  })

  if (action === 'draft') {
    if (activeDraftStatus.value === 'partial') {
      errorMsg.value = 'Invoice ini sudah memiliki DP aktif. Gunakan tombol Bayar / Simpan DP untuk memperbarui.'
      return
    }
    saving.value = true
    errorMsg.value = null
    try {
      const { error: rpcError } = await supabase.rpc('process_pos_checkout', {
        p_customer_name: resolvedName,
        p_owner_id: selectedOwnerId.value || null,
        p_visit_id: activeDraftVisitId.value || null,
        p_status: 'draft',
        p_payment_method: null,
        p_total_amount: cartTotal.value,
        p_items: itemsPayload,
        p_created_by: cashierName,
      })
      if (rpcError) throw rpcError

      let draftCleanupWarning = ''
      if (currentDraftId) {
        const { error: delItemsErr } = await supabase.from('invoice_items').delete().eq('invoice_id', currentDraftId)
        const { error: delInvErr } = await supabase.from('invoices').delete().eq('id', currentDraftId)
        if (delItemsErr || delInvErr) {
          draftCleanupWarning = `Draft baru tersimpan, tapi gagal menghapus draft lama: ${delItemsErr?.message || delInvErr?.message}`
        }
      }
      resetCart()
      await fetchAll()
      if (draftCleanupWarning) errorMsg.value = draftCleanupWarning
      else showSuccess(`Draft tagihan "${resolvedName}" berhasil disimpan.`)
    } catch (err: any) {
      errorMsg.value = err.message || 'Gagal menyimpan draft tagihan'
    } finally {
      saving.value = false
    }
    return
  }

  // Validation for pay / deposit / settlement
  if (isOverpaid.value) {
    errorMsg.value = `Total tagihan (${formatIDR(cartTotal.value)}) tidak boleh lebih kecil dari DP yang sudah dibayar (${formatIDR(prevPaid)}).`
    return
  }

  if (paymentMode.value === 'full' && groomers.value.length > 0 && missingGroomerItems.value.length > 0) {
    const names = missingGroomerItems.value.map((i) => i.description).join(', ')
    errorMsg.value = `Pilih groomer dulu untuk item grooming: ${names}.`
    return
  }

  const payAmt = effectivePaymentAmount.value

  if (paymentMode.value === 'deposit') {
    if (!selectedOwnerId.value && !customerName.value.trim()) {
      errorMsg.value = 'Untuk transaksi DP, pilih atau isi nama pelanggan terlebih dahulu.'
      return
    }
    if (payAmt <= 0) {
      errorMsg.value = 'Nominal DP harus lebih dari 0.'
      return
    }
    if (payAmt >= remainingDue.value) {
      errorMsg.value = 'Nominal DP harus lebih kecil dari sisa tagihan. Pilih mode Lunas untuk bayar penuh.'
      return
    }
  }

  if (payAmt > 0 && paymentMethod.value === 'cash' && amountReceived.value < payAmt) {
    errorMsg.value = 'Uang diterima kurang dari nominal yang harus dibayar.'
    return
  }

  saving.value = true
  errorMsg.value = null
  try {
    const now = new Date().toISOString()
    const notesClean = depositNotes.value.trim() || null
    const receivedVal = paymentMethod.value === 'cash' ? amountReceived.value : payAmt
    const changeVal = paymentMethod.value === 'cash' ? cashChange.value : 0
    let targetInvoiceId: string | null = null

    if (currentDraftId) {
      // Update existing draft / unpaid / partial invoice in place (preserves visit_id & DP payment records)
      const { data: updatedId, error: rpcError } = await supabase.rpc('record_invoice_payment', {
        p_invoice_id: currentDraftId,
        p_customer_name: resolvedName,
        p_owner_id: selectedOwnerId.value || null,
        p_payment_method: paymentMethod.value,
        p_total_amount: cartTotal.value,
        p_payment_amount: payAmt,
        p_received_amount: receivedVal,
        p_change_amount: changeVal,
        p_items: itemsPayload,
        p_notes: notesClean,
        p_created_by: cashierName,
      })
      if (rpcError) throw rpcError
      targetInvoiceId = String(updatedId || currentDraftId)
    } else if (paymentMode.value === 'deposit') {
      const { data: newDepositId, error: rpcError } = await supabase.rpc('process_pos_deposit', {
        p_customer_name: resolvedName,
        p_owner_id: selectedOwnerId.value || null,
        p_visit_id: null,
        p_payment_method: paymentMethod.value,
        p_total_amount: cartTotal.value,
        p_deposit_amount: payAmt,
        p_received_amount: receivedVal,
        p_change_amount: changeVal,
        p_items: itemsPayload,
        p_notes: notesClean,
        p_created_by: cashierName,
      })
      if (rpcError) throw rpcError
      targetInvoiceId = String(newDepositId)
    } else {
      const { data: newInvoiceId, error: rpcError } = await supabase.rpc('process_pos_checkout', {
        p_customer_name: resolvedName,
        p_owner_id: selectedOwnerId.value || null,
        p_visit_id: null,
        p_status: 'paid',
        p_payment_method: paymentMethod.value,
        p_total_amount: cartTotal.value,
        p_items: itemsPayload,
        p_created_by: cashierName,
      })
      if (rpcError) throw rpcError
      targetInvoiceId = String(newInvoiceId)
    }

    if (targetInvoiceId) {
      const rem = projectedRemainingBalance.value
      const mode: 'full' | 'deposit' | 'settlement' =
        rem > 0 ? 'deposit' : prevPaid > 0 ? 'settlement' : 'full'

      completedInvoice.value = {
        id: targetInvoiceId,
        customer_name: resolvedName,
        customer_phone: customerPhone.value.trim() || undefined,
        items: [...cart.value],
        subtotal: cartSubtotal.value,
        discount_total: discountTotal.value,
        total: cartTotal.value,
        payment_method: paymentMethod.value,
        received: receivedVal,
        change: changeVal,
        paid_at: now,
        payment_mode: mode,
        paid_before: prevPaid,
        payment_amount: payAmt,
        total_paid: prevPaid + payAmt,
        remaining_balance: rem,
        cashier_name: cashierName,
        notes: notesClean || undefined,
      }
    }

    resetCart()
    await fetchAll()
  } catch (err: any) {
    errorMsg.value = err.message || 'Gagal memproses pembayaran'
  } finally {
    saving.value = false
  }
}

onMounted(fetchAll)
</script>

<template>
  <div class="space-y-6">
    <!-- Toast Notifications -->
    <div
      v-if="errorMsg"
      class="print:hidden fixed top-4 right-4 z-[60] max-w-sm rounded-lg border border-destructive/40 bg-destructive text-destructive-foreground px-4 py-3 text-sm shadow-lg flex items-start gap-3"
    >
      <span class="flex-1 break-words">{{ errorMsg }}</span>
      <button type="button" @click="errorMsg = null" class="font-bold opacity-80 hover:opacity-100"><X class="h-4 w-4" /></button>
    </div>
    <div
      v-if="successMsg"
      class="print:hidden fixed top-4 right-4 z-[60] max-w-sm rounded-lg border border-border bg-primary text-primary-foreground px-4 py-3 text-sm shadow-lg flex items-start gap-3"
    >
      <span class="flex-1 break-words">{{ successMsg }}</span>
      <button type="button" @click="successMsg = null" class="font-bold opacity-80 hover:opacity-100"><X class="h-4 w-4" /></button>
    </div>

    <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 print:hidden">
      <div>
        <h1 class="text-2xl font-semibold tracking-tight">Sales / Billing</h1>
        <p class="text-sm text-muted-foreground">Walk-in retail checkout, DP/deposit reservasi, tagihan klinik & struk 58mm/WA.</p>
      </div>
      <Button :variant="activeShift ? 'outline' : 'default'" size="sm" class="gap-1.5 w-fit" @click="showShiftModal = true">
        <Clock class="h-4 w-4" />
        <span>{{ activeShift ? 'Shift: ' + activeShift.opened_by + ' (Tutup)' : 'Buka Shift Kasir' }}</span>
      </Button>
    </div>

    <Card v-if="unpaidInvoices.length > 0" class="print:hidden">
      <CardHeader class="pb-3">
        <CardTitle class="text-sm font-medium">Pending Draft / DP Belum Lunas ({{ unpaidInvoices.length }})</CardTitle>
      </CardHeader>
      <CardContent class="flex flex-wrap gap-2">
        <button
          v-for="inv in unpaidInvoices"
          :key="inv.id"
          @click="loadDraftInvoice(inv)"
          class="rounded-md border px-3 py-2 text-xs flex items-center gap-2 transition-colors"
          :class="activeDraftId === inv.id ? 'border-primary bg-muted font-medium' : 'border-border hover:bg-muted/50'"
        >
          <Badge
            v-if="inv.status === 'partial'"
            variant="outline"
            class="text-[9px] px-1 py-0 border-amber-500/50 bg-amber-500/10 text-amber-600 dark:text-amber-400"
          >
            DP
          </Badge>
          <span>{{ inv.customer_name || 'Clinic Client' }}</span>
          <span class="text-muted-foreground">
            {{ inv.status === 'partial' ? 'Sisa ' + formatIDR(inv.balance_due ?? Math.max(0, inv.total_amount - (inv.paid_amount ?? 0))) : formatIDR(inv.total_amount) }}
          </span>
        </button>
      </CardContent>
    </Card>

    <div class="grid gap-6 lg:grid-cols-3 print:hidden">
      <div class="lg:col-span-2 space-y-4">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div class="inline-flex rounded-md border border-border p-1 bg-muted/40 w-fit">
            <button
              v-for="tab in ([
                { key: 'retail', label: 'Retail Products' },
                { key: 'medicine', label: 'Medicines' },
                { key: 'service', label: 'Services' },
              ] as const)"
              :key="tab.key"
              @click="catalogTab = tab.key"
              class="px-3 py-1.5 text-sm font-medium rounded-sm transition-colors"
              :class="catalogTab === tab.key ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'"
            >
              {{ tab.label }}
            </button>
          </div>
          <div class="flex items-center gap-2 w-full sm:w-auto">
            <div class="relative flex-1 sm:w-64">
              <Search class="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input
                v-model="searchQuery"
                placeholder="Cari nama, SKU, atau barcode..."
                class="pl-9"
                @keydown.enter.prevent="handlePosSearchEnter"
              />
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              class="h-9 gap-1.5 shrink-0"
              @click="scanStatusMsg = null; showScannerModal = true"
            >
              <ScanBarcode class="h-4 w-4" />
              <span>Scan</span>
            </Button>
          </div>
        </div>

        <div v-if="loading" class="text-sm text-muted-foreground py-8">Loading catalog...</div>

        <template v-else>
          <div v-if="catalogTab === 'retail'" class="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <button
              v-for="item in pagedRetail" :key="item.id"
              @click="addToCart({ item_type: 'retail', reference_id: item.id, description: item.name, unit: item.unit, unit_price: item.selling_price }, 1)"
              class="text-left rounded-lg border border-border bg-card p-3 hover:border-primary/60 hover:bg-muted/50 transition-colors space-y-1.5"
            >
              <div class="flex items-start justify-between gap-2">
                <div class="h-7 w-7 rounded-md bg-secondary text-secondary-foreground flex items-center justify-center shrink-0">
                  <Package class="h-4 w-4" />
                </div>
                <span class="text-[10px] font-mono text-muted-foreground">{{ item.sku }}</span>
              </div>
              <p class="font-medium text-sm line-clamp-2 pt-0.5">{{ item.name }}</p>
              <p class="text-xs text-muted-foreground">Stock: {{ safeStock(item.current_stock) }} {{ item.unit }}</p>
              <p class="text-sm font-semibold pt-0.5 text-primary">{{ formatIDR(item.selling_price) }}</p>
            </button>
          </div>

          <div v-else-if="catalogTab === 'medicine'" class="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <button
              v-for="item in pagedMedicines" :key="item.id"
              @click="addToCart({ item_type: 'medicine', reference_id: item.id, description: item.name, unit: item.base_unit, unit_price: item.unit_price }, 0.5)"
              class="text-left rounded-lg border border-border bg-card p-3 hover:border-primary/60 hover:bg-muted/50 transition-colors space-y-1.5"
            >
              <div class="h-7 w-7 rounded-md bg-secondary text-secondary-foreground flex items-center justify-center">
                <Pill class="h-4 w-4" />
              </div>
              <p class="font-medium text-sm line-clamp-2 pt-0.5">{{ item.name }}</p>
              <p class="text-xs text-muted-foreground">Stock: {{ safeStock(item.current_stock) }} {{ item.base_unit }}</p>
              <p class="text-sm font-semibold pt-0.5 text-primary">{{ formatIDR(item.unit_price) }} / {{ item.base_unit }}</p>
            </button>
          </div>

          <div v-else class="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <button
              v-for="item in pagedServices" :key="item.id"
              @click="addToCart({ item_type: 'service', reference_id: item.id, description: item.name, unit: 'service', unit_price: item.price, is_grooming: (item.category || '').toLowerCase() === 'grooming' }, 1)"
              class="text-left rounded-lg border border-border bg-card p-3 hover:border-primary/60 hover:bg-muted/50 transition-colors space-y-1.5"
            >
              <div class="h-7 w-7 rounded-md bg-accent text-accent-foreground flex items-center justify-center">
                <Scissors class="h-4 w-4" />
              </div>
              <p class="font-medium text-sm line-clamp-2 pt-0.5">{{ item.name }}</p>
              <p class="text-xs capitalize text-muted-foreground">{{ item.category }}</p>
              <p class="text-sm font-semibold pt-0.5 text-primary">{{ formatIDR(item.price) }}</p>
            </button>
          </div>

          <div v-if="hasMore" class="flex flex-col items-center gap-1 pt-2">
            <Button variant="outline" size="sm" @click="visibleCount += PAGE_SIZE">
              Load More ({{ activeTotalCount - visibleCount }} remaining)
            </Button>
          </div>
          <p v-else class="text-center text-xs text-muted-foreground pt-1">
            Showing {{ activeTotalCount }} items
          </p>
        </template>
      </div>

      <Card class="h-fit sticky top-6">
        <CardHeader class="pb-3 border-b border-border flex flex-row items-center justify-between">
          <CardTitle class="text-base flex items-center gap-2">
            <ReceiptText class="h-4 w-4" />
            <span>
              {{ activeDraftStatus === 'partial' ? 'Pelunasan DP' : activeDraftId ? 'Draft Invoice' : 'Current Bill' }}
            </span>
          </CardTitle>
          <button v-if="activeDraftId || cart.length > 0" @click="resetCart" class="text-xs text-muted-foreground hover:text-foreground">Clear</button>
        </CardHeader>
        <CardContent class="p-4 space-y-4">
          <!-- Info banner saat membuka invoice DP aktif -->
          <div
            v-if="activeDraftStatus === 'partial' && activeDraftPaidAmount > 0"
            class="rounded-md border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs space-y-1"
          >
            <div class="flex items-center justify-between font-medium text-amber-700 dark:text-amber-300">
              <span>DP Sudah Masuk</span>
              <span>{{ formatIDR(activeDraftPaidAmount) }}</span>
            </div>
            <div class="flex items-center justify-between font-bold">
              <span>Sisa Pelunasan</span>
              <span>{{ formatIDR(remainingDue) }}</span>
            </div>
            <p class="text-[10px] text-muted-foreground">Item tambahan bisa langsung dimasukkan ke keranjang sebelum pelunasan.</p>
          </div>

          <!-- Customer Selection & Quick-Add -->
          <div class="space-y-2">
            <div class="flex items-center justify-between gap-2">
              <label class="text-xs font-medium">Pelanggan</label>
              <div class="flex items-center gap-1">
                <Button type="button" variant="outline" size="sm" class="h-6 px-2 text-[11px] gap-1" @click="openCustomerPicker">
                  <Users class="h-3 w-3" />
                  <span>{{ selectedOwner ? 'Ganti' : 'Pilih' }}</span>
                </Button>
                <Button type="button" variant="default" size="sm" class="h-6 px-2 text-[11px] gap-1" @click="openQuickAddOwner(false)">
                  <UserPlus class="h-3 w-3" />
                  <span>Baru</span>
                </Button>
              </div>
            </div>

            <div
              v-if="selectedOwner"
              class="rounded-md border border-primary/40 bg-primary/5 p-2.5 space-y-2"
            >
              <div class="flex items-start justify-between gap-2">
                <div class="min-w-0 space-y-1">
                  <div class="flex flex-wrap items-center gap-1.5">
                    <p class="text-sm font-semibold leading-tight truncate">{{ selectedOwner.name }}</p>
                    <Badge v-if="selectedOwner.customer_group" variant="secondary" class="text-[10px] px-1.5 py-0">
                      {{ selectedOwner.customer_group }}
                    </Badge>
                    <span v-else class="text-[10px] text-muted-foreground">Tanpa Grup</span>
                  </div>
                  <p v-if="getOwnerPets(selectedOwner.id).length > 0" class="text-[11px] text-muted-foreground flex items-center gap-1">
                    <PawPrint class="h-3 w-3 shrink-0" />
                    <span class="truncate">{{ getOwnerPets(selectedOwner.id).map((p) => p.name).join(', ') }}</span>
                  </p>
                </div>
                <button
                  v-if="activeDraftPaidAmount === 0"
                  type="button"
                  @click="clearSelectedOwner"
                  class="text-muted-foreground hover:text-foreground p-0.5 shrink-0"
                  title="Lepas pelanggan (kembali ke Walk-in)"
                >
                  <X class="h-3.5 w-3.5" />
                </button>
              </div>
              <Input v-model="customerPhone" placeholder="No. WA untuk struk (0812...)" class="h-7 text-xs bg-background" />
            </div>

            <div v-else class="grid grid-cols-2 gap-2">
              <div class="space-y-1">
                <Input v-model="customerName" placeholder="Walk-in Customer" class="h-8 text-xs" />
              </div>
              <div class="space-y-1">
                <Input v-model="customerPhone" placeholder="WA: 0812..." class="h-8 text-xs" />
              </div>
            </div>
          </div>

          <div v-if="cart.length === 0" class="py-6 text-center text-xs text-muted-foreground border border-dashed border-border rounded-md">
            Click items on the left to add them to the bill.
          </div>
          <div v-else class="space-y-3 max-h-60 overflow-y-auto pr-1">
            <div v-for="(item, idx) in cart" :key="`${item.item_type}-${item.reference_id}`" class="flex flex-col gap-1.5 pb-2 border-b border-border last:border-0">
              <div class="flex items-start justify-between gap-2">
                <span class="text-sm font-medium leading-tight">{{ item.description }}</span>
                <button @click="cart.splice(idx, 1)" class="text-muted-foreground hover:text-foreground"><Trash2 class="h-3.5 w-3.5" /></button>
              </div>
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-1">
                  <Button variant="outline" size="icon" class="h-6 w-6" @click="updateQty(idx, item.qty - (item.item_type === 'medicine' ? 0.25 : 1))"><Minus class="h-3 w-3" /></Button>
                  <Input :model-value="item.qty" @update:model-value="(v) => updateQty(idx, Number(v))" type="number" step="0.01" class="h-6 w-14 text-center text-xs px-1" />
                  <Button variant="outline" size="icon" class="h-6 w-6" @click="updateQty(idx, item.qty + (item.item_type === 'medicine' ? 0.25 : 1))"><Plus class="h-3 w-3" /></Button>
                </div>
                <span class="text-xs font-semibold">{{ formatIDR(item.subtotal) }}</span>
              </div>
              <div v-if="item.is_grooming || item.show_commission" class="space-y-1.5 pt-1">
                <div class="flex items-center gap-1.5">
                  <select
                    v-model="item.staff_id"
                    @change="recalcCommission(item)"
                    class="h-7 flex-1 min-w-0 rounded-md border px-2 text-[11px]"
                    :class="item.is_grooming && !item.staff_id ? 'border-amber-500 bg-amber-500/10' : 'border-input bg-background'"
                  >
                    <option :value="null">{{ item.is_grooming ? '-- Wajib Pilih Groomer --' : '-- Pilih Staf Komisi --' }}</option>
                    <option
                      v-for="g in (item.is_grooming ? groomers : activeStaff)"
                      :key="g.id"
                      :value="g.id"
                    >{{ g.name }}</option>
                  </select>
                  <button
                    v-if="!item.is_grooming"
                    type="button"
                    class="text-[10px] text-muted-foreground hover:text-destructive px-1"
                    @click="item.show_commission = false; item.staff_id = null; item.commission_rate = 0; item.commission_amount = 0"
                    title="Hapus komisi item"
                  >
                    ✕
                  </button>
                </div>
                <div class="flex items-center gap-1.5">
                  <div class="flex items-center rounded-md border border-input bg-background overflow-hidden w-24 shrink-0">
                    <input
                      v-model.number="item.commission_rate"
                      type="number"
                      min="0"
                      max="100"
                      step="0.5"
                      placeholder="0"
                      @input="onCommissionRateChange(item)"
                      @blur="recalcCommission(item)"
                      class="h-7 w-full bg-transparent px-2 text-[11px] text-right outline-none"
                      aria-label="Persentase komisi"
                    />
                    <span class="pr-2 pl-0.5 text-[10px] text-muted-foreground">%</span>
                  </div>
                  <span class="text-[10px] text-muted-foreground">atau</span>
                  <div class="flex items-center rounded-md border border-input bg-background overflow-hidden flex-1 min-w-0">
                    <span class="pl-2 pr-0.5 text-[10px] text-muted-foreground">Rp</span>
                    <input
                      v-model.number="item.commission_amount"
                      type="number"
                      min="0"
                      step="500"
                      placeholder="0"
                      @input="onCommissionAmountChange(item)"
                      @blur="recalcCommission(item)"
                      class="h-7 w-full bg-transparent px-1.5 text-[11px] text-right outline-none"
                      aria-label="Nominal komisi Rupiah"
                    />
                  </div>
                </div>
                <p v-if="item.staff_id && (item.commission_amount || 0) > 0" class="text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                  Komisi: +{{ formatIDR(item.commission_amount || 0) }} ({{ item.commission_rate || 0 }}%)
                </p>
                <p v-else-if="item.is_grooming && !item.staff_id" class="text-[10px] font-medium text-amber-600 dark:text-amber-400">
                  Pilih groomer dulu (persen / nominal komisi bisa diubah bebas).
                </p>
              </div>
              <div v-else class="pt-0.5">
                <button
                  type="button"
                  class="text-[10px] text-muted-foreground hover:text-primary hover:underline"
                  @click="enableItemCommission(item)"
                >
                  + Atur komisi staf
                </button>
              </div>
            </div>
          </div>

          <div class="space-y-3 pt-2 border-t border-border">
            <div class="flex items-center gap-2">
              <div class="inline-flex rounded border border-border overflow-hidden text-xs">
                <button type="button" @click="discountType = 'amount'" class="px-2 py-1" :class="discountType === 'amount' ? 'bg-primary text-primary-foreground' : 'bg-background'">Rp</button>
                <button type="button" @click="discountType = 'percent'" class="px-2 py-1" :class="discountType === 'percent' ? 'bg-primary text-primary-foreground' : 'bg-background'">%</button>
              </div>
              <Input v-model.number="discountValue" type="number" min="0" step="1" placeholder="Discount" class="h-7 text-xs" />
            </div>

            <div class="space-y-1 text-xs">
              <div v-if="discountTotal > 0" class="flex justify-between text-muted-foreground">
                <span>Discount</span>
                <span>-{{ formatIDR(discountTotal) }}</span>
              </div>
              <div class="flex items-center justify-between text-sm font-bold">
                <span>{{ activeDraftPaidAmount > 0 ? 'Total Tagihan' : 'Total' }}</span>
                <span>{{ formatIDR(cartTotal) }}</span>
              </div>
              <div v-if="activeDraftPaidAmount > 0" class="flex justify-between text-muted-foreground">
                <span>DP Sebelumnya</span>
                <span>-{{ formatIDR(activeDraftPaidAmount) }}</span>
              </div>
              <div v-if="activeDraftPaidAmount > 0" class="flex justify-between text-base font-bold text-primary">
                <span>Sisa Tagihan</span>
                <span>{{ formatIDR(remainingDue) }}</span>
              </div>
              <div v-if="totalCommission > 0" class="flex justify-between text-emerald-600 dark:text-emerald-400 font-medium">
                <span>Total Komisi Staf (internal)</span>
                <span>{{ formatIDR(totalCommission) }}</span>
              </div>
              <p v-if="isOverpaid" class="text-[11px] text-destructive font-medium">
                Total tagihan lebih kecil dari DP yang sudah masuk. Sesuaikan item/diskon.
              </p>
            </div>

            <!-- Toggle Mode Bayar: Lunas vs DP / Deposit -->
            <div v-if="remainingDue > 1" class="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                @click="paymentMode = 'full'"
                class="h-8 rounded-md border text-xs font-medium transition-colors"
                :class="paymentMode === 'full' ? 'bg-primary text-primary-foreground border-primary' : 'border-border text-muted-foreground hover:text-foreground'"
              >
                {{ activeDraftPaidAmount > 0 ? 'Lunasi Sisa' : 'Bayar Lunas' }}
              </button>
              <button
                type="button"
                @click="paymentMode = 'deposit'"
                class="h-8 rounded-md border text-xs font-medium inline-flex items-center justify-center gap-1 transition-colors"
                :class="paymentMode === 'deposit' ? 'bg-amber-600 text-white border-amber-600' : 'border-border text-muted-foreground hover:text-foreground'"
              >
                <Wallet class="h-3.5 w-3.5" />
                <span>{{ activeDraftPaidAmount > 0 ? 'Tambah DP' : 'Bayar DP' }}</span>
              </button>
            </div>

            <!-- Form Input DP / Deposit -->
            <div
              v-if="paymentMode === 'deposit' && remainingDue > 1"
              class="rounded-md border border-amber-500/40 bg-amber-500/5 p-2.5 space-y-2"
            >
              <div class="flex flex-wrap gap-1">
                <button type="button" class="px-2 py-0.5 rounded border border-border bg-background text-[10px] hover:bg-muted" @click="setDepositPreset('25')">25%</button>
                <button type="button" class="px-2 py-0.5 rounded border border-border bg-background text-[10px] hover:bg-muted" @click="setDepositPreset('50')">50%</button>
                <button v-if="remainingDue > 50000" type="button" class="px-2 py-0.5 rounded border border-border bg-background text-[10px] hover:bg-muted" @click="setDepositPreset('50000')">50rb</button>
                <button v-if="remainingDue > 100000" type="button" class="px-2 py-0.5 rounded border border-border bg-background text-[10px] hover:bg-muted" @click="setDepositPreset('100000')">100rb</button>
              </div>
              <div class="space-y-1">
                <label class="text-[11px] font-medium">Nominal DP (Rp)</label>
                <Input v-model.number="depositAmount" type="number" min="1" step="1" placeholder="Contoh: 50000" class="h-8 text-xs bg-background" />
              </div>
              <Input v-model="depositNotes" placeholder="Catatan reservasi (mis: Grooming / Pet Hotel 2 mlm)" class="h-7 text-[11px] bg-background" />
              <div class="flex justify-between text-[11px]">
                <span class="text-muted-foreground">Sisa setelah DP</span>
                <span
                  class="font-semibold"
                  :class="depositAmount >= remainingDue ? 'text-destructive' : 'text-amber-600 dark:text-amber-400'"
                >
                  {{ formatIDR(projectedRemainingBalance) }}
                </span>
              </div>
              <p v-if="!selectedOwnerId && !customerName.trim()" class="text-[10px] text-amber-600 dark:text-amber-400">
                * Wajib pilih atau isi nama pelanggan untuk transaksi DP.
              </p>
            </div>

            <div v-if="effectivePaymentAmount > 0" class="grid grid-cols-2 gap-1.5">
              <button
                v-for="m in (['cash', 'qris', 'transfer', 'card'] as const)" :key="m" type="button" @click="paymentMethod = m"
                class="rounded-md border px-2 py-1.5 text-xs font-medium uppercase transition-colors"
                :class="paymentMethod === m ? 'bg-primary text-primary-foreground border-primary' : 'border-border hover:bg-muted'"
              >
                {{ m }}
              </button>
            </div>

            <div v-if="paymentMethod === 'cash' && effectivePaymentAmount > 0" class="space-y-1">
              <div class="flex gap-1.5">
                <Input v-model.number="amountReceived" type="number" min="0" step="1" placeholder="Uang diterima (Rp)" class="h-8 text-xs flex-1" />
                <Button type="button" variant="outline" size="sm" class="h-8 px-2.5 text-[11px] shrink-0" @click="amountReceived = effectivePaymentAmount">
                  Uang Pas
                </Button>
              </div>
              <div class="flex justify-between text-xs"><span class="text-muted-foreground">Kembalian</span><span class="font-semibold">{{ formatIDR(cashChange) }}</span></div>
            </div>

            <div class="flex gap-2">
              <Button
                v-if="activeDraftStatus !== 'partial'"
                variant="outline"
                class="gap-1.5"
                :disabled="cart.length === 0 || saving"
                @click="saveInvoice('draft')"
              >
                <PauseCircle class="h-4 w-4" />
                <span>Hold</span>
              </Button>
              <Button
                class="flex-1"
                :class="paymentMode === 'deposit' ? 'bg-amber-600 hover:bg-amber-700 text-white' : ''"
                :disabled="cart.length === 0 || saving || isOverpaid"
                @click="saveInvoice('pay')"
              >
                {{ primaryActionLabel }}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>

    <!-- Modal Pilih Pelanggan -->
    <div
      v-if="showCustomerModal"
      class="print:hidden fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
      @click.self="showCustomerModal = false"
    >
      <Card class="w-full max-w-lg bg-background border-border max-h-[88vh] flex flex-col overflow-hidden">
        <CardHeader class="flex flex-row items-center justify-between pb-3 border-b border-border shrink-0">
          <div>
            <CardTitle class="text-base">Pilih Pelanggan</CardTitle>
            <p class="text-[11px] text-muted-foreground">Cari nama, No. WA, hewan, atau filter grup pelanggan.</p>
          </div>
          <button type="button" @click="showCustomerModal = false"><X class="h-4 w-4" /></button>
        </CardHeader>

        <CardContent class="p-4 space-y-3 flex flex-col min-h-0">
          <div class="flex gap-2 shrink-0">
            <div class="relative flex-1">
              <Search class="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input v-model="customerSearch" placeholder="Cari nama, WA, hewan, atau grup..." class="pl-9 h-9 text-sm" />
            </div>
            <Button type="button" size="sm" class="h-9 gap-1.5 shrink-0" @click="openQuickAddOwner(true)">
              <UserPlus class="h-4 w-4" />
              <span>Baru</span>
            </Button>
          </div>

          <div class="flex flex-wrap gap-1.5 shrink-0">
            <button
              type="button"
              class="px-2.5 py-1 rounded-full text-xs font-medium border transition-colors"
              :class="customerGroupFilter === '__all__' ? 'bg-primary text-primary-foreground border-primary' : 'border-border text-muted-foreground hover:text-foreground'"
              @click="customerGroupFilter = '__all__'"
            >
              Semua ({{ owners.length }})
            </button>
            <button
              type="button"
              class="px-2.5 py-1 rounded-full text-xs font-medium border transition-colors"
              :class="customerGroupFilter === '__none__' ? 'bg-primary text-primary-foreground border-primary' : 'border-border text-muted-foreground hover:text-foreground'"
              @click="customerGroupFilter = '__none__'"
            >
              Tanpa Grup
            </button>
            <button
              v-for="grp in allCustomerGroups"
              :key="grp"
              type="button"
              class="px-2.5 py-1 rounded-full text-xs font-medium border transition-colors"
              :class="customerGroupFilter.toLowerCase() === grp.toLowerCase() ? 'bg-primary text-primary-foreground border-primary' : 'border-border text-muted-foreground hover:text-foreground'"
              @click="customerGroupFilter = grp"
            >
              {{ grp }}
            </button>
          </div>

          <div class="overflow-y-auto flex-1 space-y-1.5 pr-1 min-h-[160px]">
            <div v-if="filteredOwners.length === 0" class="py-8 text-center space-y-2 border border-dashed border-border rounded-md">
              <p class="text-xs text-muted-foreground">Tidak ada pelanggan yang cocok.</p>
              <Button type="button" size="sm" variant="outline" class="gap-1.5" @click="openQuickAddOwner(true)">
                <UserPlus class="h-3.5 w-3.5" />
                <span>Tambah Pelanggan Baru</span>
              </Button>
            </div>

            <button
              v-for="owner in filteredOwners"
              :key="owner.id"
              type="button"
              @click="selectOwner(owner)"
              class="w-full text-left rounded-md border px-3 py-2.5 flex items-center justify-between gap-2 transition-colors"
              :class="selectedOwnerId === owner.id ? 'border-primary bg-primary/5' : 'border-border hover:bg-muted/60'"
            >
              <div class="min-w-0 space-y-0.5">
                <div class="flex flex-wrap items-center gap-1.5">
                  <span class="font-medium text-sm truncate">{{ owner.name }}</span>
                  <Badge v-if="owner.customer_group" variant="secondary" class="text-[10px] px-1.5 py-0">
                    {{ owner.customer_group }}
                  </Badge>
                </div>
                <p class="text-xs text-muted-foreground">
                  {{ owner.phone_wa || 'Belum ada WA' }}
                  <span v-if="owner.address"> · {{ owner.address }}</span>
                </p>
                <p v-if="getOwnerPets(owner.id).length > 0" class="text-[11px] text-muted-foreground flex items-center gap-1">
                  <PawPrint class="h-3 w-3 shrink-0" />
                  <span class="truncate">{{ getOwnerPets(owner.id).map((p) => `${p.name} (${p.species})`).join(', ') }}</span>
                </p>
              </div>
              <Check v-if="selectedOwnerId === owner.id" class="h-4 w-4 text-primary shrink-0" />
            </button>
          </div>
        </CardContent>
      </Card>
    </div>

    <!-- Modal Quick-Add Pelanggan -->
    <div
      v-if="showQuickOwnerModal"
      class="print:hidden fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
      @click.self="showQuickOwnerModal = false"
    >
      <Card class="w-full max-w-md bg-background border-border max-h-[90vh] overflow-y-auto">
        <CardHeader class="flex flex-row items-center justify-between pb-3 border-b border-border">
          <CardTitle class="text-base flex items-center gap-2">
            <UserPlus class="h-4 w-4" />
            <span>Tambah Pelanggan Baru</span>
          </CardTitle>
          <button type="button" @click="showQuickOwnerModal = false"><X class="h-4 w-4" /></button>
        </CardHeader>

        <CardContent class="pt-4">
          <form @submit.prevent="saveQuickOwner" class="space-y-3.5">
            <div class="space-y-1">
              <label class="text-xs font-medium">Nama Pelanggan *</label>
              <Input v-model="quickOwnerForm.name" required placeholder="Contoh: Budi Santoso" />
            </div>

            <div class="space-y-1">
              <label class="text-xs font-medium">No. WhatsApp</label>
              <Input v-model="quickOwnerForm.phone_wa" placeholder="081234567890" />
              <div
                v-if="duplicatePhoneOwner"
                class="rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-2 text-[11px] flex items-center justify-between gap-2"
              >
                <span class="truncate">No. WA mirip dengan <strong>{{ duplicatePhoneOwner.name }}</strong></span>
                <Button type="button" size="sm" variant="outline" class="h-6 px-2 text-[11px] shrink-0" @click="selectOwner(duplicatePhoneOwner)">
                  Pilih
                </Button>
              </div>
            </div>

            <div class="space-y-1.5">
              <label class="text-xs font-medium">Grup Pelanggan (opsional)</label>
              <div class="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  class="px-2 py-0.5 rounded-full text-[11px] border transition-colors"
                  :class="quickOwnerForm.customer_group.trim() === '' ? 'bg-primary text-primary-foreground border-primary' : 'border-border text-muted-foreground hover:text-foreground'"
                  @click="quickOwnerForm.customer_group = ''"
                >
                  Tanpa Grup
                </button>
                <button
                  v-for="grp in groupChipOptions"
                  :key="grp"
                  type="button"
                  class="px-2 py-0.5 rounded-full text-[11px] border transition-colors"
                  :class="quickOwnerForm.customer_group.trim().toLowerCase() === grp.toLowerCase() ? 'bg-primary text-primary-foreground border-primary' : 'border-border text-muted-foreground hover:text-foreground'"
                  @click="quickOwnerForm.customer_group = grp"
                >
                  {{ grp }}
                </button>
              </div>
              <Input v-model="quickOwnerForm.customer_group" placeholder="Atau ketik nama grup baru..." class="h-8 text-xs" />
            </div>

            <div class="space-y-1">
              <label class="text-xs font-medium">Alamat (opsional)</label>
              <Input v-model="quickOwnerForm.address" placeholder="Dukuh Kupang, Surabaya" />
            </div>

            <div class="space-y-1">
              <label class="text-xs font-medium">Catatan (opsional)</label>
              <Input v-model="quickOwnerForm.notes" placeholder="Preferensi, alergi, dll..." />
            </div>

            <div class="rounded-md border border-border p-2.5 space-y-2.5">
              <label class="flex items-center gap-2 text-xs font-medium cursor-pointer select-none">
                <input v-model="quickAddPet" type="checkbox" class="rounded border-input" />
                <PawPrint class="h-3.5 w-3.5 text-muted-foreground" />
                <span>Sekalian tambah data hewan (opsional)</span>
              </label>
              <div v-if="quickAddPet" class="space-y-2">
                <Input v-model="quickPetForm.name" placeholder="Nama hewan (Mochi)" class="h-8 text-xs" />
                <div class="grid grid-cols-2 gap-2">
                  <select v-model="quickPetForm.species" class="h-8 rounded-md border border-input bg-background px-2 text-xs">
                    <option value="Cat">Kucing (Cat)</option>
                    <option value="Dog">Anjing (Dog)</option>
                    <option value="Rabbit">Kelinci (Rabbit)</option>
                    <option value="Bird">Burung (Bird)</option>
                    <option value="Other">Lainnya (Other)</option>
                  </select>
                  <select v-model="quickPetForm.gender" class="h-8 rounded-md border border-input bg-background px-2 text-xs">
                    <option value="Male">Jantan</option>
                    <option value="Female">Betina</option>
                  </select>
                </div>
              </div>
            </div>

            <div class="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" @click="showQuickOwnerModal = false">Batal</Button>
              <Button type="submit" :disabled="savingOwner">
                {{ savingOwner ? 'Menyimpan...' : 'Simpan & Pilih' }}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>

    <ReceiptModal :invoice="completedInvoice" @close="completedInvoice = null" />
    <CashierShiftModal :open="showShiftModal" :active-shift="activeShift" @close="showShiftModal = false" @updated="(s) => (activeShift = s)" @error="(m) => (errorMsg = m)" />
    <BarcodeScannerModal :open="showScannerModal" :continuous="true" title="Scan Barcode Kasir (POS)" hint="Scan kemasan untuk langsung memasukkan barang ke keranjang." :status-message="scanStatusMsg" :status-type="scanStatusType" @close="showScannerModal = false" @detected="handleBarcodeDetected" />
  </div>
</template>