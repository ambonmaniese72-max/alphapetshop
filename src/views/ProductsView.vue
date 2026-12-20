<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue'
import { supabase } from '@/lib/supabase'
import type { RetailProduct, ClinicMedicine, ServiceItem } from '@/types/database'
import ProductFormModal from '@/components/products/ProductFormModal.vue'
import StockOpnameModal from '@/components/products/StockOpnameModal.vue'
import StockOpnameSessionModal from '@/components/products/StockOpnameSessionModal.vue'
import StockOpnameHistoryPanel from '@/components/products/StockOpnameHistoryPanel.vue'
import BarcodeScannerModal from '@/components/common/BarcodeScannerModal.vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Plus,
  Search,
  Pencil,
  Trash2,
  X,
  ClipboardCheck,
  Download,
  ScanBarcode,
  ClipboardList,
  History,
} from 'lucide-vue-next'

type TabKey = 'retail' | 'medicine' | 'service' | 'history'
type StockFilter = 'all' | 'low' | 'empty'

const PAGE_SIZE = 30

const activeTab = ref<TabKey>('retail')
const stockFilter = ref<StockFilter>('all')
const searchQuery = ref('')
const visibleCount = ref(PAGE_SIZE)
const loading = ref(false)
const errorMsg = ref<string | null>(null)
const successMsg = ref<string | null>(null)
let successTimer: ReturnType<typeof setTimeout> | null = null

const retailProducts = ref<RetailProduct[]>([])
const clinicMedicines = ref<ClinicMedicine[]>([])
const services = ref<ServiceItem[]>([])
const hasDraftSession = ref(false)
const activeCashierName = ref('staff')
const historyRefreshKey = ref(0)

const showFormModal = ref(false)
const editingItem = ref<RetailProduct | ClinicMedicine | ServiceItem | null>(null)

const showOpnameModal = ref(false)
const opnameItem = ref<RetailProduct | ClinicMedicine | null>(null)

const showSessionModal = ref(false)
const showSearchScanner = ref(false)

const showSuccess = (msg: string) => {
  successMsg.value = msg
  if (successTimer) clearTimeout(successTimer)
  successTimer = setTimeout(() => {
    successMsg.value = null
  }, 4500)
}

watch([activeTab, stockFilter, searchQuery], () => {
  visibleCount.value = PAGE_SIZE
})

const formatIDR = (val: number) =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(val)

const fetchMeta = async () => {
  const [draftRes, shiftRes] = await Promise.all([
    supabase
      .from('stock_opname_sessions')
      .select('id')
      .eq('status', 'draft')
      .limit(1)
      .maybeSingle(),
    supabase
      .from('cashier_shifts')
      .select('opened_by')
      .eq('status', 'open')
      .order('opened_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ])
  if (!draftRes.error) hasDraftSession.value = Boolean(draftRes.data?.id)
  if (!shiftRes.error && shiftRes.data?.opened_by) activeCashierName.value = shiftRes.data.opened_by
}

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
    await fetchMeta()
    historyRefreshKey.value += 1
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
    const bc = ((p as any).barcode ?? '').toLowerCase()
    const okSearch =
      !q ||
      p.name.toLowerCase().includes(q) ||
      (p.sku ?? '').toLowerCase().includes(q) ||
      bc.includes(q) ||
      p.category.toLowerCase().includes(q)
    return okSearch && matchesStock(p.current_stock, p.min_stock)
  })
})

const filteredMedicines = computed(() => {
  const q = searchQuery.value.toLowerCase().trim()
  return clinicMedicines.value.filter((m) => {
    const bc = ((m as any).barcode ?? '').toLowerCase()
    const okSearch = !q || m.name.toLowerCase().includes(q) || bc.includes(q)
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

const formActiveTab = computed<'retail' | 'medicine' | 'service'>(() =>
  activeTab.value === 'history' ? 'retail' : activeTab.value
)

const openCreate = () => {
  editingItem.value = null
  if (activeTab.value === 'history') activeTab.value = 'retail'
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

const handleSearchBarcode = (rawCode: string) => {
  const code = rawCode.trim()
  if (!code) return
  const lower = code.toLowerCase()

  const retailMatch = retailProducts.value.find(
    (p) => ((p as any).barcode ?? '').trim().toLowerCase() === lower || (p.sku ?? '').trim().toLowerCase() === lower
  )
  if (retailMatch) {
    activeTab.value = 'retail'
    stockFilter.value = 'all'
    searchQuery.value = code
    showSuccess(`Ditemukan di Retail: ${retailMatch.name}`)
    return
  }

  const medMatch = clinicMedicines.value.find(
    (m) => ((m as any).barcode ?? '').trim().toLowerCase() === lower
  )
  if (medMatch) {
    activeTab.value = 'medicine'
    stockFilter.value = 'all'
    searchQuery.value = code
    showSuccess(`Ditemukan di Obat Klinik: ${medMatch.name}`)
    return
  }

  searchQuery.value = code
  errorMsg.value = `Barcode "${code}" belum terdaftar di produk maupun obat.`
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
    headers = ['SKU', 'Barcode', 'Nama', 'Kategori', 'Stok', 'Min Stok', 'Satuan', 'Harga Modal', 'Harga Jual']
    rows = filteredRetail.value.map((p) => [
      p.sku ?? '',
      (p as any).barcode ?? '',
      p.name,
      p.category,
      String(p.current_stock),
      String(p.min_stock),
      p.unit,
      String(p.cost_price),
      String(p.selling_price),
    ])
  } else if (activeTab.value === 'medicine') {
    headers = ['Barcode', 'Nama', 'Stok', 'Min Stok', 'Satuan', 'Harga Satuan', 'Expired']
    rows = filteredMedicines.value.map((m) => [
      (m as any).barcode ?? '',
      m.name,
      String(m.current_stock),
      String(m.min_stock),
      m.base_unit,
      String(m.unit_price),
      m.expiry_date ?? '',
    ])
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
    <!-- Toast Notifications -->
    <div
      v-if="errorMsg"
      class="fixed top-4 right-4 z-[60] max-w-sm rounded-lg border border-destructive/40 bg-destructive text-destructive-foreground px-4 py-3 text-sm shadow-lg flex items-start gap-3"
    >
      <span class="flex-1 break-words">{{ errorMsg }}</span>
      <button type="button" @click="errorMsg = null" class="opacity-80 hover:opacity-100"><X class="h-4 w-4" /></button>
    </div>
    <div
      v-if="successMsg"
      class="fixed top-4 right-4 z-[60] max-w-sm rounded-lg border border-border bg-primary text-primary-foreground px-4 py-3 text-sm shadow-lg flex items-start gap-3"
    >
      <span class="flex-1 break-words">{{ successMsg }}</span>
      <button type="button" @click="successMsg = null" class="opacity-80 hover:opacity-100"><X class="h-4 w-4" /></button>
    </div>

    <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
      <div>
        <h1 class="text-2xl font-semibold tracking-tight">Products & Stock Opname</h1>
        <p class="text-sm text-muted-foreground">Kelola stok fisik, barcode kemasan, sesi stock opname, obat klinik, dan jasa.</p>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <Button :variant="hasDraftSession ? 'default' : 'outline'" class="gap-1.5" @click="showSessionModal = true">
          <ClipboardList class="h-4 w-4" />
          <span>{{ hasDraftSession ? 'Lanjutkan Opname' : 'Sesi Opname' }}</span>
          <Badge v-if="hasDraftSession" variant="secondary" class="text-[10px] px-1.5 py-0">Draft</Badge>
        </Button>
        <Button v-if="activeTab !== 'history'" variant="outline" @click="exportCsv" class="gap-1.5">
          <Download class="h-4 w-4" />
          <span>Export CSV</span>
        </Button>
        <Button @click="openCreate" class="gap-1.5">
          <Plus class="h-4 w-4" />
          <span>Tambah {{ formActiveTab === 'retail' ? 'Produk' : formActiveTab === 'medicine' ? 'Obat' : 'Jasa' }}</span>
        </Button>
      </div>
    </div>

    <div class="flex flex-col md:flex-row md:items-center justify-between gap-3">
      <div class="flex flex-wrap items-center gap-2">
        <div class="inline-flex rounded-md border border-border p-1 bg-muted/40 w-fit">
          <button
            v-for="tab in ([
              { key: 'retail', label: 'Retail' },
              { key: 'medicine', label: 'Obat Klinik' },
              { key: 'service', label: 'Jasa' },
              { key: 'history', label: 'Riwayat Opname' },
            ] as const)"
            :key="tab.key"
            type="button"
            @click="activeTab = tab.key"
            class="px-3 py-1.5 text-sm font-medium rounded-sm transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
            :class="activeTab === tab.key ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'"
          >
            <History v-if="tab.key === 'history'" class="h-3.5 w-3.5" />
            <span>{{ tab.label }}</span>
          </button>
        </div>

        <select
          v-if="activeTab === 'retail' || activeTab === 'medicine'"
          v-model="stockFilter"
          class="h-9 rounded-md border border-input bg-background px-3 text-xs font-medium"
        >
          <option value="all">Semua Stok</option>
          <option value="empty">Stok Habis (&le; 0)</option>
          <option value="low">Stok Menipis</option>
        </select>
      </div>

      <div v-if="activeTab !== 'history'" class="flex items-center gap-2 w-full md:w-auto">
        <div class="relative flex-1 md:w-64">
          <Search class="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input v-model="searchQuery" placeholder="Cari nama, SKU, atau barcode..." class="pl-9" />
        </div>
        <Button type="button" variant="outline" size="sm" class="h-9 gap-1.5 shrink-0" @click="showSearchScanner = true">
          <ScanBarcode class="h-4 w-4" />
          <span>Scan</span>
        </Button>
      </div>
    </div>

    <!-- Tab Riwayat Opname & Audit Mutasi Stok -->
    <StockOpnameHistoryPanel
      v-if="activeTab === 'history'"
      :retail-products="retailProducts"
      :clinic-medicines="clinicMedicines"
      :refresh-key="historyRefreshKey"
      @error="(m) => (errorMsg = m)"
    />

    <!-- Tabel Katalog -->
    <Card v-else>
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
              <th class="text-left font-medium px-4 py-3">SKU / Barcode</th>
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
              <td class="px-4 py-3 font-mono text-xs text-muted-foreground">
                <div>{{ item.sku || '-' }}</div>
                <div v-if="(item as any).barcode" class="text-[10px] text-foreground/80">{{ (item as any).barcode }}</div>
              </td>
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
              <td class="px-4 py-3">
                <div class="font-medium">{{ item.name }}</div>
                <div v-if="(item as any).barcode" class="font-mono text-[10px] text-muted-foreground">{{ (item as any).barcode }}</div>
              </td>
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
      :active-tab="formActiveTab"
      :editing-item="editingItem"
      @close="showFormModal = false"
      @saved="fetchAll"
      @error="(m) => (errorMsg = m)"
    />

    <StockOpnameModal
      :open="showOpnameModal"
      :item-type="activeTab === 'medicine' ? 'medicine' : 'retail'"
      :item="opnameItem"
      :default-operator="activeCashierName"
      @close="showOpnameModal = false"
      @saved="(msg) => { showSuccess(msg); fetchAll() }"
      @error="(m) => (errorMsg = m)"
    />

    <StockOpnameSessionModal
      :open="showSessionModal"
      :retail-products="retailProducts"
      :clinic-medicines="clinicMedicines"
      :default-operator="activeCashierName"
      @close="showSessionModal = false"
      @catalog-updated="fetchAll"
      @draft-changed="fetchMeta"
      @finalized="(msg) => { showSuccess(msg); fetchAll(); activeTab = 'history' }"
      @error="(m) => (errorMsg = m)"
    />

    <BarcodeScannerModal
      :open="showSearchScanner"
      :continuous="false"
      title="Cari Produk dengan Barcode"
      hint="Scan barcode kemasan untuk langsung menemukan produk di tabel."
      @close="showSearchScanner = false"
      @detected="handleSearchBarcode"
    />
  </div>
</template>