<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { supabase } from '@/lib/supabase'
import type { RetailProduct, ClinicMedicine, ServiceItem } from '@/types/database'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Plus, Search, Pencil, Trash2, X } from 'lucide-vue-next'

type TabKey = 'retail' | 'medicine' | 'service'

const activeTab = ref<TabKey>('retail')
const searchQuery = ref('')
const loading = ref(false)
const errorMsg = ref<string | null>(null)

const retailProducts = ref<RetailProduct[]>([])
const clinicMedicines = ref<ClinicMedicine[]>([])
const services = ref<ServiceItem[]>([])

const showModal = ref(false)
const editingId = ref<string | null>(null)

const retailForm = ref({
  sku: '',
  name: '',
  category: 'food',
  unit: 'pcs',
  current_stock: 0,
  min_stock: 0,
  cost_price: 0,
  selling_price: 0,
  is_active: true,
})

const medicineForm = ref({
  name: '',
  base_unit: 'ml',
  current_stock: 0,
  min_stock: 0,
  unit_price: 0,
  expiry_date: '',
})

const serviceForm = ref({
  category: 'clinic' as 'clinic' | 'grooming' | 'hotel',
  name: '',
  price: 0,
  is_active: true,
})

const formatIDR = (val: number) =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(val)

const fetchAll = async () => {
  loading.value = true
  errorMsg.value = null
  try {
    const [rRes, mRes, sRes] = await Promise.all([
      supabase.from('retail_products').select('*').order('created_at', { ascending: false }),
      supabase.from('clinic_medicines').select('*').order('created_at', { ascending: false }),
      supabase.from('services').select('*').order('created_at', { ascending: false }),
    ])
    if (rRes.error) throw rRes.error
    if (mRes.error) throw mRes.error
    if (sRes.error) throw sRes.error
    retailProducts.value = (rRes.data ?? []) as RetailProduct[]
    clinicMedicines.value = (mRes.data ?? []) as ClinicMedicine[]
    services.value = (sRes.data ?? []) as ServiceItem[]
  } catch (err: any) {
    errorMsg.value = err.message || 'Failed to load data'
  } finally {
    loading.value = false
  }
}

const filteredRetail = computed(() => {
  const q = searchQuery.value.toLowerCase().trim()
  if (!q) return retailProducts.value
  return retailProducts.value.filter(
    (p) => p.name.toLowerCase().includes(q) || (p.sku ?? '').toLowerCase().includes(q) || p.category.toLowerCase().includes(q)
  )
})

const filteredMedicines = computed(() => {
  const q = searchQuery.value.toLowerCase().trim()
  if (!q) return clinicMedicines.value
  return clinicMedicines.value.filter((m) => m.name.toLowerCase().includes(q))
})

const filteredServices = computed(() => {
  const q = searchQuery.value.toLowerCase().trim()
  if (!q) return services.value
  return services.value.filter((s) => s.name.toLowerCase().includes(q) || s.category.toLowerCase().includes(q))
})

const openCreate = () => {
  editingId.value = null
  retailForm.value = { sku: '', name: '', category: 'food', unit: 'pcs', current_stock: 0, min_stock: 0, cost_price: 0, selling_price: 0, is_active: true }
  medicineForm.value = { name: '', base_unit: 'ml', current_stock: 0, min_stock: 0, unit_price: 0, expiry_date: '' }
  serviceForm.value = { category: 'clinic', name: '', price: 0, is_active: true }
  showModal.value = true
}

const openEditRetail = (item: RetailProduct) => {
  editingId.value = item.id
  retailForm.value = {
    sku: item.sku ?? '',
    name: item.name,
    category: item.category,
    unit: item.unit,
    current_stock: item.current_stock,
    min_stock: item.min_stock,
    cost_price: item.cost_price,
    selling_price: item.selling_price,
    is_active: item.is_active,
  }
  showModal.value = true
}

const openEditMedicine = (item: ClinicMedicine) => {
  editingId.value = item.id
  medicineForm.value = {
    name: item.name,
    base_unit: item.base_unit,
    current_stock: item.current_stock,
    min_stock: item.min_stock,
    unit_price: item.unit_price,
    expiry_date: item.expiry_date ?? '',
  }
  showModal.value = true
}

const openEditService = (item: ServiceItem) => {
  editingId.value = item.id
  serviceForm.value = {
    category: item.category,
    name: item.name,
    price: item.price,
    is_active: item.is_active,
  }
  showModal.value = true
}

const saveItem = async () => {
  errorMsg.value = null
  try {
    if (activeTab.value === 'retail') {
      const payload = { ...retailForm.value, sku: retailForm.value.sku.trim() || null }
      const { error } = editingId.value
        ? await supabase.from('retail_products').update(payload).eq('id', editingId.value)
        : await supabase.from('retail_products').insert(payload)
      if (error) throw error
    } else if (activeTab.value === 'medicine') {
      const payload = { ...medicineForm.value, expiry_date: medicineForm.value.expiry_date || null }
      const { error } = editingId.value
        ? await supabase.from('clinic_medicines').update(payload).eq('id', editingId.value)
        : await supabase.from('clinic_medicines').insert(payload)
      if (error) throw error
    } else {
      const payload = { ...serviceForm.value }
      const { error } = editingId.value
        ? await supabase.from('services').update(payload).eq('id', editingId.value)
        : await supabase.from('services').insert(payload)
      if (error) throw error
    }
    showModal.value = false
    await fetchAll()
  } catch (err: any) {
    errorMsg.value = err.message || 'Failed to save item'
  }
}

const deleteItem = async (id: string) => {
  if (!confirm('Delete this item?')) return
  errorMsg.value = null
  try {
    const table = activeTab.value === 'retail' ? 'retail_products' : activeTab.value === 'medicine' ? 'clinic_medicines' : 'services'
    const { error } = await supabase.from(table).delete().eq('id', id)
    if (error) throw error
    await fetchAll()
  } catch (err: any) {
    errorMsg.value = err.message || 'Failed to delete item'
  }
}

onMounted(fetchAll)
</script>

<template>
  <div class="space-y-6">
    <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
      <div>
        <h1 class="text-2xl font-semibold tracking-tight">Products & Services</h1>
        <p class="text-sm text-muted-foreground">Manage retail products, clinic medicines (decimal stock), and services.</p>
      </div>
      <Button @click="openCreate" class="gap-2">
        <Plus class="h-4 w-4" />
        <span>Add {{ activeTab === 'retail' ? 'Product' : activeTab === 'medicine' ? 'Medicine' : 'Service' }}</span>
      </Button>
    </div>

    <div v-if="errorMsg" class="rounded-md border border-border bg-muted px-4 py-3 text-sm flex items-center justify-between">
      <span>{{ errorMsg }}</span>
      <button @click="errorMsg = null"><X class="h-4 w-4" /></button>
    </div>

    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div class="inline-flex rounded-md border border-border p-1 bg-muted/40 w-fit">
        <button
          v-for="tab in ([
            { key: 'retail', label: 'Retail Products' },
            { key: 'medicine', label: 'Clinic Medicines' },
            { key: 'service', label: 'Services' },
          ] as const)"
          :key="tab.key"
          @click="activeTab = tab.key"
          class="px-3 py-1.5 text-sm font-medium rounded-sm transition-colors"
          :class="activeTab === tab.key ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'"
        >
          {{ tab.label }}
        </button>
      </div>

      <div class="relative w-full sm:w-64">
        <Search class="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
        <Input v-model="searchQuery" placeholder="Search..." class="pl-9" />
      </div>
    </div>

    <Card>
      <CardHeader class="pb-3">
        <CardTitle class="text-base">
          {{ activeTab === 'retail' ? 'Retail Products' : activeTab === 'medicine' ? 'Clinic Medicines' : 'Services' }}
        </CardTitle>
      </CardHeader>
      <CardContent class="p-0 overflow-x-auto">
        <div v-if="loading" class="p-6 text-sm text-muted-foreground">Loading...</div>

        <table v-else-if="activeTab === 'retail'" class="w-full text-sm">
          <thead class="border-b border-border text-muted-foreground">
            <tr>
              <th class="text-left font-medium px-4 py-3">SKU</th>
              <th class="text-left font-medium px-4 py-3">Name</th>
              <th class="text-left font-medium px-4 py-3">Category</th>
              <th class="text-right font-medium px-4 py-3">Stock</th>
              <th class="text-right font-medium px-4 py-3">Selling Price</th>
              <th class="text-right font-medium px-4 py-3">Actions</th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="filteredRetail.length === 0">
              <td colspan="6" class="px-4 py-8 text-center text-muted-foreground">No retail products yet.</td>
            </tr>
            <tr v-for="item in filteredRetail" :key="item.id" class="border-b border-border last:border-0 hover:bg-muted/30">
              <td class="px-4 py-3 font-mono text-xs text-muted-foreground">{{ item.sku || '-' }}</td>
              <td class="px-4 py-3 font-medium">{{ item.name }}</td>
              <td class="px-4 py-3 capitalize text-muted-foreground">{{ item.category }}</td>
              <td class="px-4 py-3 text-right" :class="item.current_stock <= item.min_stock ? 'font-semibold underline' : ''">
                {{ item.current_stock }} {{ item.unit }}
              </td>
              <td class="px-4 py-3 text-right">{{ formatIDR(item.selling_price) }}</td>
              <td class="px-4 py-3 text-right space-x-1 whitespace-nowrap">
                <Button variant="ghost" size="icon" @click="openEditRetail(item)"><Pencil class="h-4 w-4" /></Button>
                <Button variant="ghost" size="icon" @click="deleteItem(item.id)"><Trash2 class="h-4 w-4" /></Button>
              </td>
            </tr>
          </tbody>
        </table>

        <table v-else-if="activeTab === 'medicine'" class="w-full text-sm">
          <thead class="border-b border-border text-muted-foreground">
            <tr>
              <th class="text-left font-medium px-4 py-3">Name</th>
              <th class="text-right font-medium px-4 py-3">Current Stock</th>
              <th class="text-right font-medium px-4 py-3">Unit Price</th>
              <th class="text-left font-medium px-4 py-3">Expiry Date</th>
              <th class="text-right font-medium px-4 py-3">Actions</th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="filteredMedicines.length === 0">
              <td colspan="5" class="px-4 py-8 text-center text-muted-foreground">No clinic medicines yet.</td>
            </tr>
            <tr v-for="item in filteredMedicines" :key="item.id" class="border-b border-border last:border-0 hover:bg-muted/30">
              <td class="px-4 py-3 font-medium">{{ item.name }}</td>
              <td class="px-4 py-3 text-right" :class="item.current_stock <= item.min_stock ? 'font-semibold underline' : ''">
                {{ item.current_stock }} {{ item.base_unit }}
              </td>
              <td class="px-4 py-3 text-right">{{ formatIDR(item.unit_price) }}</td>
              <td class="px-4 py-3 text-muted-foreground">{{ item.expiry_date || '-' }}</td>
              <td class="px-4 py-3 text-right space-x-1 whitespace-nowrap">
                <Button variant="ghost" size="icon" @click="openEditMedicine(item)"><Pencil class="h-4 w-4" /></Button>
                <Button variant="ghost" size="icon" @click="deleteItem(item.id)"><Trash2 class="h-4 w-4" /></Button>
              </td>
            </tr>
          </tbody>
        </table>

        <table v-else class="w-full text-sm">
          <thead class="border-b border-border text-muted-foreground">
            <tr>
              <th class="text-left font-medium px-4 py-3">Name</th>
              <th class="text-left font-medium px-4 py-3">Category</th>
              <th class="text-right font-medium px-4 py-3">Price</th>
              <th class="text-right font-medium px-4 py-3">Actions</th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="filteredServices.length === 0">
              <td colspan="4" class="px-4 py-8 text-center text-muted-foreground">No services yet.</td>
            </tr>
            <tr v-for="item in filteredServices" :key="item.id" class="border-b border-border last:border-0 hover:bg-muted/30">
              <td class="px-4 py-3 font-medium">{{ item.name }}</td>
              <td class="px-4 py-3 capitalize text-muted-foreground">{{ item.category }}</td>
              <td class="px-4 py-3 text-right">{{ formatIDR(item.price) }}</td>
              <td class="px-4 py-3 text-right space-x-1 whitespace-nowrap">
                <Button variant="ghost" size="icon" @click="openEditService(item)"><Pencil class="h-4 w-4" /></Button>
                <Button variant="ghost" size="icon" @click="deleteItem(item.id)"><Trash2 class="h-4 w-4" /></Button>
              </td>
            </tr>
          </tbody>
        </table>
      </CardContent>
    </Card>

    <div v-if="showModal" class="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <Card class="w-full max-w-md bg-background border-border">
        <CardHeader class="flex flex-row items-center justify-between pb-3">
          <CardTitle class="text-base">
            {{ editingId ? 'Edit' : 'Add' }} {{ activeTab === 'retail' ? 'Retail Product' : activeTab === 'medicine' ? 'Clinic Medicine' : 'Service' }}
          </CardTitle>
          <button @click="showModal = false"><X class="h-4 w-4" /></button>
        </CardHeader>
        <CardContent>
          <form @submit.prevent="saveItem" class="space-y-4">
            <template v-if="activeTab === 'retail'">
              <div class="grid grid-cols-2 gap-3">
                <div class="space-y-1">
                  <label class="text-xs font-medium">SKU (optional)</label>
                  <Input v-model="retailForm.sku" placeholder="FD-001" />
                </div>
                <div class="space-y-1">
                  <label class="text-xs font-medium">Category</label>
                  <select v-model="retailForm.category" class="w-full h-9 rounded-md border border-input bg-background px-3 text-sm">
                    <option value="food">Food</option>
                    <option value="litter">Litter</option>
                    <option value="vitamin">Vitamin</option>
                    <option value="accessories">Accessories</option>
                  </select>
                </div>
              </div>
              <div class="space-y-1">
                <label class="text-xs font-medium">Product Name</label>
                <Input v-model="retailForm.name" required placeholder="Royal Canin Kitten 2kg" />
              </div>
              <div class="grid grid-cols-3 gap-3">
                <div class="space-y-1">
                  <label class="text-xs font-medium">Unit</label>
                  <Input v-model="retailForm.unit" required placeholder="pcs" />
                </div>
                <div class="space-y-1">
                  <label class="text-xs font-medium">Stock</label>
                  <Input v-model.number="retailForm.current_stock" type="number" step="1" required />
                </div>
                <div class="space-y-1">
                  <label class="text-xs font-medium">Min Stock</label>
                  <Input v-model.number="retailForm.min_stock" type="number" step="1" required />
                </div>
              </div>
              <div class="grid grid-cols-2 gap-3">
                <div class="space-y-1">
                  <label class="text-xs font-medium">Cost Price</label>
                  <Input v-model.number="retailForm.cost_price" type="number" step="100" required />
                </div>
                <div class="space-y-1">
                  <label class="text-xs font-medium">Selling Price</label>
                  <Input v-model.number="retailForm.selling_price" type="number" step="100" required />
                </div>
              </div>
            </template>

            <template v-else-if="activeTab === 'medicine'">
              <div class="space-y-1">
                <label class="text-xs font-medium">Medicine Name</label>
                <Input v-model="medicineForm.name" required placeholder="Amoxicillin Inj" />
              </div>
              <div class="grid grid-cols-3 gap-3">
                <div class="space-y-1">
                  <label class="text-xs font-medium">Base Unit</label>
                  <Input v-model="medicineForm.base_unit" required placeholder="ml / tab" />
                </div>
                <div class="space-y-1">
                  <label class="text-xs font-medium">Stock (decimal)</label>
                  <Input v-model.number="medicineForm.current_stock" type="number" step="0.01" required />
                </div>
                <div class="space-y-1">
                  <label class="text-xs font-medium">Min Stock</label>
                  <Input v-model.number="medicineForm.min_stock" type="number" step="0.01" required />
                </div>
              </div>
              <div class="grid grid-cols-2 gap-3">
                <div class="space-y-1">
                  <label class="text-xs font-medium">Unit Price</label>
                  <Input v-model.number="medicineForm.unit_price" type="number" step="100" required />
                </div>
                <div class="space-y-1">
                  <label class="text-xs font-medium">Expiry Date</label>
                  <Input v-model="medicineForm.expiry_date" type="date" />
                </div>
              </div>
            </template>

            <template v-else>
              <div class="space-y-1">
                <label class="text-xs font-medium">Category</label>
                <select v-model="serviceForm.category" class="w-full h-9 rounded-md border border-input bg-background px-3 text-sm">
                  <option value="clinic">Clinic</option>
                  <option value="grooming">Grooming</option>
                  <option value="hotel">Hotel</option>
                </select>
              </div>
              <div class="space-y-1">
                <label class="text-xs font-medium">Service Name</label>
                <Input v-model="serviceForm.name" required placeholder="Full Grooming Cat" />
              </div>
              <div class="space-y-1">
                <label class="text-xs font-medium">Price</label>
                <Input v-model.number="serviceForm.price" type="number" step="1000" required />
              </div>
            </template>

            <div class="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" @click="showModal = false">Cancel</Button>
              <Button type="submit">Save</Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  </div>
</template>
