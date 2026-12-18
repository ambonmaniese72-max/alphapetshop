<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue'
import { supabase } from '@/lib/supabase'
import type { RetailProduct, ClinicMedicine, ServiceItem } from '@/types/database'
import ProductFormModal from '@/components/products/ProductFormModal.vue'
import StockOpnameModal from '@/components/products/StockOpnameModal.vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Plus, Search, Pencil, Trash2, X, ClipboardCheck, Download } from 'lucide-vue-next'

type TabKey = 'retail' | 'medicine' | 'service'
type StockFilter = 'all' | 'low' | 'empty'

const PAGE_SIZE = 30

const activeTab = ref<TabKey>('retail')
const stockFilter = ref<StockFilter>('all')
const searchQuery = ref('')
const visibleCount = ref(PAGE_SIZE)
const loading = ref(false)
const errorMsg = ref<string | null>(null)

const retailProducts = ref<RetailProduct[]>([])
const clinicMedicines = ref<ClinicMedicine[]>([])
const services = ref<ServiceItem[]>([])

const showFormModal = ref(false)
const editingItem = ref<RetailProduct | ClinicMedicine | ServiceItem | null>(null)

const showOpnameModal = ref(false)
const opnameItem = ref<RetailProduct | ClinicMedicine | null>(null)

watch([activeTab, stockFilter, searchQuery], () => {
  visibleCount.value = PAGE_SIZE
})

const formatIDR = (val: number) =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(val)

const fetchAll = async () => {
  loading.value = true
  errorMsg.value = null
  try {
    const [rRes, mRes, sRes] = await Promise.all([
      supabase.from('retail_products').select('*').order('name'),
      supabase.from('clinic_medicines').select('*').order('name'),
      supabase.from('services').select('*').order('name'),
    ])
    if (rRes.error) throw rRes.error
    if (mRes.error) throw mRes.error
    if (sRes.error) throw sRes.error
    retailProducts.value = (rRes.data ?? []) as RetailProduct[]
    clinicMedicines.value = (mRes.data ?? []) as ClinicMedicine[]
    services.value = (sRes.data ?? []) as ServiceItem[]
  } catch (err: any) {
    errorMsg.value = err.message || 'Gagal memuat data'
  } finally {
    loading.value = false
  }
}

const matchesStock = (stock: number, minStock: number) => {
  if (stockFilter.value === 'empty') return stock <= 0
  if (stockFilter.value === 'low') return stock > 0 && stock <= minStock
  return true
}

const filteredRetail = computed(() => {
  const q = searchQuery.value.toLowerCase().trim()
  return retailProducts.value.filter((p) => {
    const okSearch = !q || p.name.toLowerCase().includes(q) || (p.sku ?? '').toLowerCase().includes(q) || p.category.toLowerCase().includes(q)
    return okSearch && matchesStock(p.current_stock, p.min_stock)
  })
})

const filteredMedicines = computed(() => {
  const q = searchQuery.value.toLowerCase().trim()
  return clinicMedicines.value.filter((m) => {
    const okSearch = !q || m.name.toLowerCase().includes(q)
    return okSearch && matchesStock(m.current_stock, m.min_stock)
  })
})

const filteredServices = computed(() => {
  const q = searchQuery.value.toLowerCase().trim()
  if (!q) return services.value
  return services.value.filter((s) => s.name.toLowerCase().includes(q) || s.category.toLowerCase().includes(q))
})

const activeTotal = computed(() =>
  activeTab.value === 'retail'
    ? filteredRetail.value.length
    : activeTab.value === 'medicine'
    ? filteredMedicines.value.length
    : filteredServices.value.length
)

const pagedRetail = computed(() => filteredRetail.value.slice(0, visibleCount.value))
const pagedMedicines = computed(() => filteredMedicines.value.slice(0, visibleCount.value))
const pagedServices = computed(() => filteredServices.value.slice(0, visibleCount.value))

const openCreate = () => {
  editingItem.value = null
  showFormModal.value = true
}

const openEdit = (item: RetailProduct | ClinicMedicine | ServiceItem) => {
  editingItem.value = item
  showFormModal.value = true
}

const openOpname = (item: RetailProduct | ClinicMedicine) => {
  opnameItem.value = item
  showOpnameModal.value = true
}

const deleteItem = async (id: string) => {
  if (!confirm('Hapus item ini?')) return
  errorMsg.value = null
  try {
    const table = activeTab.value === 'retail' ? 'retail_products' : activeTab.value === 'medicine' ? 'clinic_medicines' : 'services'
    const { error } = await supabase.from(table).delete().eq('id', id)
    if (error) throw error
    await fetchAll()
  } catch (err: any) {
    errorMsg.value = err.message || 'Gagal menghapus item'
  }
}

const exportCsv = () => {
  let headers: string[] = []
  let rows: string[][] = []
  if (activeTab.value === 'retail') {
    headers = ['SKU', 'Nama', 'Kategori', 'Stok', 'Min Stok', 'Satuan', 'Harga Modal', 'Harga Jual']
    rows = filteredRetail.value.map((p) => [p.sku ?? '', p.name, p.category, String(p.current_stock), String(p.min_stock), p.unit, String(p.cost_price), String(p.selling_price)])
  } else if (activeTab.value === 'medicine') {
    headers = ['Nama', 'Stok', 'Min Stok', 'Satuan', 'Harga Satuan', 'Expired']
    rows = filteredMedicines.value.map((m) => [m.name, String(m.current_stock), String(m.min_stock), m.base_unit, String(m.unit_price), m.expiry_date ?? ''])
  } else {
    headers = ['Nama', 'Kategori', 'Harga']
    rows = filteredServices.value.map((s) => [s.name, s.category, String(s.price)])
  }
  const csv = [headers, ...rows].map((r) => r.map((v) => `"${v.replace(/"/g, '""')}"`).join(',')).join('\n')
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `alpha-${activeTab.value}-${new Date().toISOString().slice(0, 10)}.csv`
  a.click()
  URL.revokeObjectURL(url)
}

onMounted(fetchAll)
</script>

<template>
  <div class="space-y-6">
    <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
      <div>
        <h1 class="text-2xl font-semibold tracking-tight">Products & Stock Opname</h1>
        <p class="text-sm text-muted-foreground">Kelola stok fisik, harga jual/modal, obat klinik, dan jasa.</p>
      </div>
      <div class="flex items-center gap-2">
        <Button variant="outline" @click="exportCsv" class="gap-1.5">
          <Download class="h-4 w-4" />
          <span>Export CSV</span>
        </Button>
        <Button @click="openCreate" class="gap-1.5">
          <Plus class="h-4 w-4" />
          <span>Tambah {{ activeTab === 'retail' ? 'Produk' : activeTab === 'medicine' ? 'Obat' : 'Jasa' }}</span>
        </Button>
      </div>
    </div>

    <div v-if="errorMsg" class="rounded-md border border-border bg-muted px-4 py-3 text-sm flex items-center justify-between">
      <span>{{ errorMsg }}</span>
      <button @click="errorMsg = null"><X class="h-4 w-4" /></button>
    </div>

    <div class="flex flex-col md:flex-row md:items-center justify-between gap-3">
      <div class="flex flex-wrap items-center gap-2">
        <div class="inline-flex rounded-md border border-border p-1 bg-muted/40 w-fit">
          <button
            v-for="tab in ([
              { key: 'retail', label: 'Retail' },
              { key: 'medicine', label: 'Obat Klinik' },
              { key: 'service', label: 'Jasa' },
            ] as const)"
            :key="tab.key"
            @click="activeTab = tab.key"
            class="px-3 py-1.5 text-sm font-medium rounded-sm transition-colors"
            :class="activeTab === tab.key ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'"
          >
            {{ tab.label }}
          </button>
        </div>

        <select
          v-if="activeTab !== 'service'"
          v-model="stockFilter"
          class="h-9 rounded-md border border-input bg-background px-3 text-xs font-medium"
        >
          <option value="all">Semua Stok</option>
          <option value="empty">Stok Habis (≤ 0)</option>
          <option value="low">Stok Menipis</option>
        </select>
      </div>

      <div class="relative w-full md:w-64">
        <Search class="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
        <Input v-model="searchQuery" placeholder="Cari nama atau SKU..." class="pl-9" />
      </div>
    </div>

    <Card>
      <CardHeader class="pb-3 flex flex-row items-center justify-between">
        <CardTitle class="text-base">
          {{ activeTab === 'retail' ? 'Retail Products' : activeTab === 'medicine' ? 'Clinic Medicines' : 'Services' }}
        </CardTitle>
        <span class="text-xs text-muted-foreground">{{ activeTotal }} item</span>
      </CardHeader>
      <CardContent class="p-0 overflow-x-auto">
        <div v-if="loading" class="p-6 text-sm text-muted-foreground">Memuat data...</div>

        <table v-else-if="activeTab === 'retail'" class="w-full text-sm">
          <thead class="border-b border-border text-muted-foreground">
            <tr>
              <th class="text-left font-medium px-4 py-3">SKU</th>
              <th class="text-left font-medium px-4 py-3">Nama</th>
              <th class="text-right font-medium px-4 py-3">Stok</th>
              <th class="text-right font-medium px-4 py-3">Modal</th>
              <th class="text-right font-medium px-4 py-3">Harga Jual</th>
              <th class="text-right font-medium px-4 py-3">Aksi</th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="pagedRetail.length === 0"><td colspan="6" class="px-4 py-8 text-center text-muted-foreground">Tidak ada produk.</td></tr>
            <tr v-for="item in pagedRetail" :key="item.id" class="border-b border-border last:border-0 hover:bg-muted/30">
              <td class="px-4 py-3 font-mono text-xs text-muted-foreground">{{ item.sku || '-' }}</td>
              <td class="px-4 py-3 font-medium">{{ item.name }}</td>
              <td class="px-4 py-3 text-right" :class="item.current_stock <= item.min_stock ? 'font-semibold text-amber-600 dark:text-amber-400' : ''">
                {{ item.current_stock }} {{ item.unit }}
              </td>
              <td class="px-4 py-3 text-right text-muted-foreground">{{ formatIDR(item.cost_price) }}</td>
              <td class="px-4 py-3 text-right font-medium">{{ formatIDR(item.selling_price) }}</td>
              <td class="px-4 py-3 text-right space-x-1 whitespace-nowrap">
                <Button variant="outline" size="sm" class="h-7 text-xs gap-1" @click="openOpname(item)">
                  <ClipboardCheck class="h-3.5 w-3.5" />
                  <span>Opname</span>
                </Button>
                <Button variant="ghost" size="icon" class="h-7 w-7" @click="openEdit(item)"><Pencil class="h-3.5 w-3.5" /></Button>
                <Button variant="ghost" size="icon" class="h-7 w-7" @click="deleteItem(item.id)"><Trash2 class="h-3.5 w-3.5" /></Button>
              </td>
            </tr>
          </tbody>
        </table>

        <table v-else-if="activeTab === 'medicine'" class="w-full text-sm">
          <thead class="border-b border-border text-muted-foreground">
            <tr>
              <th class="text-left font-medium px-4 py-3">Nama</th>
              <th class="text-right font-medium px-4 py-3">Stok</th>
              <th class="text-right font-medium px-4 py-3">Harga</th>
              <th class="text-left font-medium px-4 py-3">Expired</th>
              <th class="text-right font-medium px-4 py-3">Aksi</th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="pagedMedicines.length === 0"><td colspan="5" class="px-4 py-8 text-center text-muted-foreground">Tidak ada obat.</td></tr>
            <tr v-for="item in pagedMedicines" :key="item.id" class="border-b border-border last:border-0 hover:bg-muted/30">
              <td class="px-4 py-3 font-medium">{{ item.name }}</td>
              <td class="px-4 py-3 text-right" :class="item.current_stock <= item.min_stock ? 'font-semibold text-amber-600 dark:text-amber-400' : ''">
                {{ item.current_stock }} {{ item.base_unit }}
              </td>
              <td class="px-4 py-3 text-right">{{ formatIDR(item.unit_price) }}</td>
              <td class="px-4 py-3 text-muted-foreground">{{ item.expiry_date || '-' }}</td>
              <td class="px-4 py-3 text-right space-x-1 whitespace-nowrap">
                <Button variant="outline" size="sm" class="h-7 text-xs gap-1" @click="openOpname(item)">
                  <ClipboardCheck class="h-3.5 w-3.5" />
                  <span>Opname</span>
                </Button>
                <Button variant="ghost" size="icon" class="h-7 w-7" @click="openEdit(item)"><Pencil class="h-3.5 w-3.5" /></Button>
                <Button variant="ghost" size="icon" class="h-7 w-7" @click="deleteItem(item.id)"><Trash2 class="h-3.5 w-3.5" /></Button>
              </td>
            </tr>
          </tbody>
        </table>

        <table v-else class="w-full text-sm">
          <thead class="border-b border-border text-muted-foreground">
            <tr>
              <th class="text-left font-medium px-4 py-3">Nama Jasa</th>
              <th class="text-left font-medium px-4 py-3">Kategori</th>
              <th class="text-right font-medium px-4 py-3">Harga</th>
              <th class="text-right font-medium px-4 py-3">Aksi</th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="pagedServices.length === 0"><td colspan="4" class="px-4 py-8 text-center text-muted-foreground">Tidak ada jasa.</td></tr>
            <tr v-for="item in pagedServices" :key="item.id" class="border-b border-border last:border-0 hover:bg-muted/30">
              <td class="px-4 py-3 font-medium">{{ item.name }}</td>
              <td class="px-4 py-3 capitalize text-muted-foreground">{{ item.category }}</td>
              <td class="px-4 py-3 text-right">{{ formatIDR(item.price) }}</td>
              <td class="px-4 py-3 text-right space-x-1 whitespace-nowrap">
                <Button variant="ghost" size="icon" class="h-7 w-7" @click="openEdit(item)"><Pencil class="h-3.5 w-3.5" /></Button>
                <Button variant="ghost" size="icon" class="h-7 w-7" @click="deleteItem(item.id)"><Trash2 class="h-3.5 w-3.5" /></Button>
              </td>
            </tr>
          </tbody>
        </table>

        <div v-if="visibleCount < activeTotal" class="flex justify-center py-4 border-t border-border">
          <Button variant="outline" size="sm" @click="visibleCount += PAGE_SIZE">
            Tampilkan Lebih Banyak ({{ activeTotal - visibleCount }} tersisa)
          </Button>
        </div>
      </CardContent>
    </Card>

    <ProductFormModal
      :open="showFormModal"
      :active-tab="activeTab"
      :editing-item="editingItem"
      @close="showFormModal = false"
      @saved="fetchAll"
      @error="(m) => (errorMsg = m)"
    />

    <StockOpnameModal
      :open="showOpnameModal"
      :item-type="activeTab === 'medicine' ? 'medicine' : 'retail'"
      :item="opnameItem"
      @close="showOpnameModal = false"
      @saved="fetchAll"
      @error="(m) => (errorMsg = m)"
    />
  </div>
</template>
