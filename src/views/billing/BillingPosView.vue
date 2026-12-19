<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { supabase } from '@/lib/supabase'
import type { RetailProduct, ClinicMedicine, ServiceItem, CartItem, Invoice } from '@/types/database'
import ReceiptModal, { type CompletedInvoice } from '@/components/billing/ReceiptModal.vue'
import CashierShiftModal, { type CashierShift } from '@/components/billing/CashierShiftModal.vue'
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

interface PosCartItem extends CartItem {
  is_grooming?: boolean
  staff_id?: string | null
  commission_rate?: number
  commission_amount?: number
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
const unpaidInvoices = ref<Invoice[]>([])
const employees = ref<StaffOption[]>([])
const owners = ref<OwnerRow[]>([])
const pets = ref<PetOption[]>([])

// Cart & checkout state
const activeDraftId = ref<string | null>(null)
const activeDraftVisitId = ref<string | null>(null)
const selectedOwnerId = ref<string | null>(null)
const customerName = ref('')
const customerPhone = ref('')
const cart = ref<PosCartItem[]>([])
const discountType = ref<'amount' | 'percent'>('amount')
const discountValue = ref<number>(0)
const paymentMethod = ref<'cash' | 'qris' | 'transfer' | 'card'>('cash')
const amountReceived = ref<number>(0)
const completedInvoice = ref<CompletedInvoice | null>(null)
const activeShift = ref<CashierShift | null>(null)
const showShiftModal = ref(false)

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
  const onlyGroomers = employees.value.filter((e) => e.role === 'groomer')
  return onlyGroomers.length > 0 ? onlyGroomers : employees.value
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
      supabase.from('invoices').select('*').in('status', ['draft', 'unpaid']).order('created_at', { ascending: false }),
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

    if (invRes.error) errs.push(`Draft invoice: ${invRes.error.message}`)
    else unpaidInvoices.value = (invRes.data ?? []) as Invoice[]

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
    ? retailProducts.value.filter((p) => p.name.toLowerCase().includes(q) || (p.sku ?? '').toLowerCase().includes(q))
    : retailProducts.value
})
const filteredMedicines = computed(() => {
  const q = searchQuery.value.toLowerCase().trim()
  return q ? clinicMedicines.value.filter((m) => m.name.toLowerCase().includes(q)) : clinicMedicines.value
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

const recalcCommission = (item: PosCartItem) => {
  if (item.is_grooming && item.staff_id) {
    item.commission_rate = 5
    item.commission_amount = Math.round(item.subtotal * 0.05)
  } else {
    item.commission_rate = 0
    item.commission_amount = 0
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

const selectOwner = (owner: OwnerRow) => {
  selectedOwnerId.value = owner.id
  customerName.value = owner.name
  customerPhone.value = owner.phone_wa || ''
  showCustomerModal.value = false
  showQuickOwnerModal.value = false
}

const clearSelectedOwner = () => {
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
  cart.value = []
  selectedOwnerId.value = null
  customerName.value = ''
  customerPhone.value = ''
  discountValue.value = 0
  amountReceived.value = 0
}

const loadDraftInvoice = async (inv: Invoice) => {
  errorMsg.value = null
  try {
    const { data: items, error } = await supabase.from('invoice_items').select('*').eq('invoice_id', inv.id)
    if (error) throw error
    activeDraftId.value = inv.id
    activeDraftVisitId.value = inv.visit_id ?? null
    selectedOwnerId.value = inv.owner_id ?? null
    const matchedOwner = inv.owner_id ? owners.value.find((o) => o.id === inv.owner_id) ?? null : null
    customerName.value = inv.customer_name || matchedOwner?.name || ''
    customerPhone.value = matchedOwner?.phone_wa || ''
    cart.value = (items ?? []).map((it: any) => ({
      item_type: it.item_type,
      reference_id: it.reference_id,
      description: it.description,
      unit: it.item_type === 'service' ? 'service' : it.item_type === 'medicine' ? 'ml' : 'pcs',
      qty: Number(it.qty),
      unit_price: Number(it.unit_price),
      subtotal: Number(it.subtotal),
      is_grooming: Boolean(it.staff_id),
      staff_id: it.staff_id ?? null,
      commission_rate: Number(it.commission_rate || 0),
      commission_amount: Number(it.commission_amount || 0),
    }))
  } catch (err: any) {
    errorMsg.value = err.message || 'Gagal memuat draft invoice'
  }
}

const cartSubtotal = computed(() => cart.value.reduce((sum, item) => sum + item.subtotal, 0))
const discountTotal = computed(() => {
  if (discountValue.value <= 0) return 0
  if (discountType.value === 'percent') return Math.min(cartSubtotal.value, Math.round((cartSubtotal.value * discountValue.value) / 100))
  return Math.min(cartSubtotal.value, discountValue.value)
})
const cartTotal = computed(() => Math.max(0, cartSubtotal.value - discountTotal.value))
const cashChange = computed(() => (paymentMethod.value === 'cash' ? Math.max(0, amountReceived.value - cartTotal.value) : 0))

const saveInvoice = async (status: 'draft' | 'paid') => {
  if (cart.value.length === 0) return
  if (status === 'paid' && paymentMethod.value === 'cash' && amountReceived.value < cartTotal.value) {
    errorMsg.value = 'Uang diterima kurang dari total tagihan.'
    return
  }

  saving.value = true
  errorMsg.value = null
  try {
    const now = new Date().toISOString()
    const resolvedName = customerName.value.trim() || selectedOwner.value?.name || 'Walk-in Customer'
    const itemsPayload = cart.value.map((item) => ({
      item_type: item.item_type,
      reference_id: item.reference_id,
      description: item.description,
      qty: item.qty,
      unit_price: item.unit_price,
      subtotal: item.subtotal,
      staff_id: item.staff_id || null,
      commission_rate: item.commission_rate || 0,
      commission_amount: item.commission_amount || 0,
    }))

    // Atomic Checkout via PostgreSQL RPC
    const { data: newInvoiceId, error: rpcError } = await supabase.rpc('process_pos_checkout', {
      p_customer_name: resolvedName,
      p_owner_id: selectedOwnerId.value || null,
      p_visit_id: activeDraftVisitId.value || null,
      p_status: status,
      p_payment_method: status === 'paid' ? paymentMethod.value : null,
      p_total_amount: cartTotal.value,
      p_items: itemsPayload,
      p_created_by: activeShift.value?.opened_by || 'cashier',
    })
    if (rpcError) throw rpcError

    let draftCleanupWarning = ''
    if (activeDraftId.value) {
      const { error: delItemsErr } = await supabase.from('invoice_items').delete().eq('invoice_id', activeDraftId.value)
      const { error: delInvErr } = await supabase.from('invoices').delete().eq('id', activeDraftId.value)
      if (delItemsErr || delInvErr) {
        draftCleanupWarning = `Transaksi tersimpan, tapi gagal menghapus draft lama: ${delItemsErr?.message || delInvErr?.message}`
      }
    }

    if (status === 'paid' && newInvoiceId) {
      completedInvoice.value = {
        id: String(newInvoiceId),
        customer_name: resolvedName,
        customer_phone: customerPhone.value.trim() || undefined,
        items: [...cart.value],
        subtotal: cartSubtotal.value,
        discount_total: discountTotal.value,
        total: cartTotal.value,
        payment_method: paymentMethod.value,
        received: paymentMethod.value === 'cash' ? amountReceived.value : cartTotal.value,
        change: cashChange.value,
        paid_at: now,
      }
    } else if (status === 'draft') {
      showSuccess(`Draft tagihan "${resolvedName}" berhasil disimpan.`)
    }

    resetCart()
    await fetchAll()
    if (draftCleanupWarning) errorMsg.value = draftCleanupWarning
  } catch (err: any) {
    errorMsg.value = err.message || 'Gagal menyimpan invoice'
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
        <p class="text-sm text-muted-foreground">Walk-in retail checkout, clinic draft invoices, PDF & WhatsApp receipts.</p>
      </div>
      <Button :variant="activeShift ? 'outline' : 'default'" size="sm" class="gap-1.5 w-fit" @click="showShiftModal = true">
        <Clock class="h-4 w-4" />
        <span>{{ activeShift ? 'Shift: ' + activeShift.opened_by + ' (Tutup)' : 'Buka Shift Kasir' }}</span>
      </Button>
    </div>

    <Card v-if="unpaidInvoices.length > 0" class="print:hidden">
      <CardHeader class="pb-3">
        <CardTitle class="text-sm font-medium">Pending Draft / Unpaid Invoices ({{ unpaidInvoices.length }})</CardTitle>
      </CardHeader>
      <CardContent class="flex flex-wrap gap-2">
        <button
          v-for="inv in unpaidInvoices"
          :key="inv.id"
          @click="loadDraftInvoice(inv)"
          class="rounded-md border px-3 py-2 text-xs flex items-center gap-3 transition-colors"
          :class="activeDraftId === inv.id ? 'border-primary bg-muted font-medium' : 'border-border hover:bg-muted/50'"
        >
          <span>{{ inv.customer_name || 'Clinic Client' }}</span>
          <span class="text-muted-foreground">{{ formatIDR(inv.total_amount) }}</span>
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
          <div class="relative w-full sm:w-64">
            <Search class="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input v-model="searchQuery" placeholder="Search name or SKU..." class="pl-9" />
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
              @click="addToCart({ item_type: 'service', reference_id: item.id, description: item.name, unit: 'service', unit_price: item.price, is_grooming: item.category === 'grooming' }, 1)"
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
            <span>{{ activeDraftId ? 'Draft Invoice' : 'Current Bill' }}</span>
          </CardTitle>
          <button v-if="activeDraftId || cart.length > 0" @click="resetCart" class="text-xs text-muted-foreground hover:text-foreground">Clear</button>
        </CardHeader>
        <CardContent class="p-4 space-y-4">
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
          <div v-else class="space-y-3 max-h-64 overflow-y-auto pr-1">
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
              <div v-if="item.is_grooming" class="flex items-center justify-between gap-2 pt-0.5">
                <select
                  v-model="item.staff_id"
                  @change="recalcCommission(item)"
                  class="h-7 flex-1 rounded-md border border-input bg-background px-2 text-[11px]"
                >
                  <option :value="null">-- Pilih Groomer (Komisi 5%) --</option>
                  <option v-for="g in groomers" :key="g.id" :value="g.id">{{ g.name }}</option>
                </select>
                <span v-if="item.commission_amount" class="text-[10px] font-medium text-primary whitespace-nowrap">
                  +{{ formatIDR(item.commission_amount) }}
                </span>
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
              <div class="flex items-center justify-between text-base font-bold">
                <span>Total</span>
                <span>{{ formatIDR(cartTotal) }}</span>
              </div>
            </div>

            <div class="grid grid-cols-2 gap-1.5">
              <button
                v-for="m in (['cash', 'qris', 'transfer', 'card'] as const)" :key="m" type="button" @click="paymentMethod = m"
                class="rounded-md border px-2 py-1.5 text-xs font-medium uppercase transition-colors"
                :class="paymentMethod === m ? 'bg-primary text-primary-foreground border-primary' : 'border-border hover:bg-muted'"
              >
                {{ m }}
              </button>
            </div>

            <div v-if="paymentMethod === 'cash'" class="space-y-1">
              <div class="flex gap-1.5">
                <Input v-model.number="amountReceived" type="number" min="0" step="1" placeholder="Uang diterima" class="h-8 text-xs flex-1" />
                <Button type="button" variant="outline" size="sm" class="h-8 px-2.5 text-[11px] shrink-0" @click="amountReceived = cartTotal">
                  Uang Pas
                </Button>
              </div>
              <div class="flex justify-between text-xs"><span class="text-muted-foreground">Kembalian</span><span class="font-semibold">{{ formatIDR(cashChange) }}</span></div>
            </div>

            <div class="flex gap-2">
              <Button variant="outline" class="gap-1.5" :disabled="cart.length === 0 || saving" @click="saveInvoice('draft')">
                <PauseCircle class="h-4 w-4" />
                <span>Hold</span>
              </Button>
              <Button class="flex-1" :disabled="cart.length === 0 || saving" @click="saveInvoice('paid')">
                {{ saving ? 'Processing...' : 'Complete Payment' }}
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

          <!-- Filter Grup Chips -->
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

          <!-- Daftar Pelanggan -->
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
                  <span v-if="owner.address"> Â· {{ owner.address }}</span>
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

            <!-- Opsional sekalian daftar 1 hewan -->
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
  </div>
</template>