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
} from 'lucide-vue-next'

type CatalogTab = 'retail' | 'medicine' | 'service'

interface StaffOption {
  id: string
  name: string
  role: string
}

interface PosCartItem extends CartItem {
  is_grooming?: boolean
  staff_id?: string | null
  commission_rate?: number
  commission_amount?: number
}

const PAGE_SIZE = 24
const route = useRoute()

const catalogTab = ref<CatalogTab>('retail')
const searchQuery = ref('')
const visibleCount = ref(PAGE_SIZE)
const loading = ref(false)
const saving = ref(false)
const errorMsg = ref<string | null>(null)

const retailProducts = ref<RetailProduct[]>([])
const clinicMedicines = ref<ClinicMedicine[]>([])
const services = ref<ServiceItem[]>([])
const unpaidInvoices = ref<Invoice[]>([])
const employees = ref<StaffOption[]>([])

// Cart & checkout state
const activeDraftId = ref<string | null>(null)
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

watch([catalogTab, searchQuery], () => {
  visibleCount.value = PAGE_SIZE
})

const formatIDR = (val: number) =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(val)

const safeStock = (val: number) => Math.max(0, Number(val || 0))

const groomers = computed(() => {
  const onlyGroomers = employees.value.filter((e) => e.role === 'groomer')
  return onlyGroomers.length > 0 ? onlyGroomers : employees.value
})

const fetchAll = async () => {
  loading.value = true
  errorMsg.value = null
  try {
    const [rRes, mRes, sRes, invRes, empRes] = await Promise.all([
      supabase.from('retail_products').select('*').eq('is_active', true).order('name'),
      supabase.from('clinic_medicines').select('*').order('name'),
      supabase.from('services').select('*').eq('is_active', true).order('name'),
      supabase.from('invoices').select('*').in('status', ['draft', 'unpaid']).order('created_at', { ascending: false }),
      supabase.from('employees').select('id, name, role').eq('is_active', true).order('name'),
    ])
    if (rRes.error) throw rRes.error
    if (mRes.error) throw mRes.error
    if (sRes.error) throw sRes.error
    if (invRes.error) throw invRes.error
    const { data: shiftData } = await supabase.from('cashier_shifts').select('*').eq('status', 'open').order('opened_at', { ascending: false }).limit(1).maybeSingle()
    activeShift.value = (shiftData as CashierShift | null) ?? null

    retailProducts.value = (rRes.data ?? []) as RetailProduct[]
    clinicMedicines.value = (mRes.data ?? []) as ClinicMedicine[]
    services.value = (sRes.data ?? []) as ServiceItem[]
    unpaidInvoices.value = (invRes.data ?? []) as Invoice[]
    employees.value = (empRes.data ?? []) as StaffOption[]

    const queryInvId = route.query.invoice_id as string | undefined
    if (queryInvId) {
      const target = unpaidInvoices.value.find((i) => i.id === queryInvId)
      if (target) await loadDraftInvoice(target)
    }
  } catch (err: any) {
    errorMsg.value = err.message || 'Failed to load catalog'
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

const resetCart = () => {
  activeDraftId.value = null
  cart.value = []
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
    customerName.value = inv.customer_name || ''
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
    errorMsg.value = err.message || 'Failed to load draft invoice'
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
    errorMsg.value = 'Amount received is less than total.'
    return
  }

  saving.value = true
  errorMsg.value = null
  try {
    const now = new Date().toISOString()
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
      p_customer_name: customerName.value.trim() || 'Walk-in Customer',
      p_owner_id: null,
      p_visit_id: null,
      p_status: status,
      p_payment_method: status === 'paid' ? paymentMethod.value : null,
      p_total_amount: cartTotal.value,
      p_items: itemsPayload,
      p_created_by: 'cashier',
    })
    if (rpcError) throw rpcError

    if (activeDraftId.value) {
      await supabase.from('invoice_items').delete().eq('invoice_id', activeDraftId.value)
      await supabase.from('invoices').delete().eq('id', activeDraftId.value)
    }

    if (status === 'paid' && newInvoiceId) {
      completedInvoice.value = {
        id: String(newInvoiceId),
        customer_name: customerName.value.trim() || 'Walk-in Customer',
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
    }

    resetCart()
    await fetchAll()
  } catch (err: any) {
    errorMsg.value = err.message || 'Failed to save invoice'
  } finally {
    saving.value = false
  }
}

onMounted(fetchAll)
</script>

<template>
  <div class="space-y-6">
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

    <div v-if="errorMsg" class="rounded-md border border-border bg-muted px-4 py-3 text-sm flex items-center justify-between print:hidden">
      <span>{{ errorMsg }}</span>
      <button @click="errorMsg = null"><X class="h-4 w-4" /></button>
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
          <div class="grid grid-cols-2 gap-2">
            <div class="space-y-1">
              <label class="text-xs font-medium">Customer Name</label>
              <Input v-model="customerName" placeholder="Walk-in Customer" class="h-8 text-xs" />
            </div>
            <div class="space-y-1">
              <label class="text-xs font-medium">WhatsApp No.</label>
              <Input v-model="customerPhone" placeholder="0812..." class="h-8 text-xs" />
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
              <Input v-model.number="discountValue" type="number" min="0" placeholder="Discount" class="h-7 text-xs" />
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
              <Input v-model.number="amountReceived" type="number" step="1000" placeholder="Cash received" class="h-8 text-xs" />
              <div class="flex justify-between text-xs"><span class="text-muted-foreground">Change</span><span class="font-semibold">{{ formatIDR(cashChange) }}</span></div>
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

    <ReceiptModal :invoice="completedInvoice" @close="completedInvoice = null" />
    <CashierShiftModal :open="showShiftModal" :active-shift="activeShift" @close="showShiftModal = false" @updated="(s) => (activeShift = s)" @error="(m) => (errorMsg = m)" />
  </div>
</template>
