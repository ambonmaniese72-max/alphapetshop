<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import {
  ClipboardList,
  Download,
  History,
  Plus,
  ScanBarcode,
  Search,
  X,
} from 'lucide-vue-next'
import { supabase } from '@/lib/supabase'
import { useActiveBranch } from '@/composables/useActiveBranch'
import type { ClinicMedicine, RetailProduct, ServiceItem } from '@/types/database'
import ProductCatalogTable from '@/components/products/ProductCatalogTable.vue'
import ProductFormModal from '@/components/products/ProductFormModal.vue'
import StockOpnameModal from '@/components/products/StockOpnameModal.vue'
import StockOpnameSessionModal from '@/components/products/StockOpnameSessionModal.vue'
import StockOpnameHistoryPanel from '@/components/products/StockOpnameHistoryPanel.vue'
import BarcodeScannerModal from '@/components/common/BarcodeScannerModal.vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { exportProductsCsv, formatIDR } from '@/utils/productsCsv'

type TabKey = 'retail' | 'medicine' | 'service' | 'history'
type StockFilter = 'all' | 'low' | 'empty'

const PAGE_SIZE = 30

const { activeBranchId, activeBranch } = useActiveBranch()

const activeTab = ref<TabKey>('retail')
const stockFilter = ref<StockFilter>('all')
const searchQuery = ref('')
const visibleCount = ref(PAGE_SIZE)
const loading = ref(false)
const errorMsg = ref<string | null>(null)
const successMsg = ref<string | null>(null)
let successTimer: ReturnType<typeof setTimeout> | null = null
let fetchSeq = 0
let metaSeq = 0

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

const fetchMeta = async () => {
  const seq = ++metaSeq
  const branch = activeBranchId.value
  const [draftRes, shiftRes] = await Promise.all([
    supabase
      .from('stock_opname_sessions')
      .select('id')
      .eq('branch_id', branch)
      .eq('status', 'draft')
      .limit(1)
      .maybeSingle(),
    supabase
      .from('cashier_shifts')
      .select('opened_by')
      .eq('branch_id', branch)
      .eq('status', 'open')
      .order('opened_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ])
  if (seq !== metaSeq || branch !== activeBranchId.value) return
  if (!draftRes.error) hasDraftSession.value = Boolean(draftRes.data?.id)
  if (!shiftRes.error) {
    activeCashierName.value = shiftRes.data?.opened_by || 'staff'
  }
}

const fetchAll = async () => {
  const seq = ++fetchSeq
  const branch = activeBranchId.value
  loading.value = true
  errorMsg.value = null
  try {
    const [rRes, mRes, sRes] = await Promise.all([
      supabase
        .from('retail_products')
        .select('*')
        .eq('branch_id', branch)
        .order('name'),
      supabase
        .from('clinic_medicines')
        .select('*')
        .eq('branch_id', branch)
        .order('name'),
      supabase.from('services').select('*').eq('branch_id', branch).order('name'),
    ])
    if (seq !== fetchSeq) return
    if (rRes.error) throw rRes.error
    if (mRes.error) throw mRes.error
    if (sRes.error) throw sRes.error
    retailProducts.value = (rRes.data ?? []) as RetailProduct[]
    clinicMedicines.value = (mRes.data ?? []) as ClinicMedicine[]
    services.value = (sRes.data ?? []) as ServiceItem[]
    await fetchMeta()
    if (seq !== fetchSeq) return
    historyRefreshKey.value += 1
  } catch (err: any) {
    if (seq !== fetchSeq) return
    errorMsg.value = err?.message || 'Gagal memuat data'
  } finally {
    if (seq === fetchSeq) loading.value = false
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
  return services.value.filter(
    (s) =>
      s.name.toLowerCase().includes(q) || s.category.toLowerCase().includes(q)
  )
})

const activeTotal = computed(() =>
  activeTab.value === 'retail'
    ? filteredRetail.value.length
    : activeTab.value === 'medicine'
      ? filteredMedicines.value.length
      : filteredServices.value.length
)

const pagedRetail = computed(() =>
  filteredRetail.value.slice(0, visibleCount.value)
)
const pagedMedicines = computed(() =>
  filteredMedicines.value.slice(0, visibleCount.value)
)
const pagedServices = computed(() =>
  filteredServices.value.slice(0, visibleCount.value)
)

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
    (p) =>
      ((p as any).barcode ?? '').trim().toLowerCase() === lower ||
      (p.sku ?? '').trim().toLowerCase() === lower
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
  if (activeTab.value === 'history') return
  if (!confirm('Hapus item ini?')) return
  errorMsg.value = null
  try {
    const table =
      activeTab.value === 'retail'
        ? 'retail_products'
        : activeTab.value === 'medicine'
          ? 'clinic_medicines'
          : 'services'
    const { error } = await supabase
      .from(table)
      .delete()
      .eq('id', id)
      .eq('branch_id', activeBranchId.value)
    if (error) throw error
    await fetchAll()
  } catch (err: any) {
    errorMsg.value = err?.message || 'Gagal menghapus item'
  }
}

const handleExportCsv = () => {
  if (activeTab.value === 'history') return
  exportProductsCsv({
    tab: activeTab.value,
    branchId: activeBranchId.value,
    retailItems: filteredRetail.value,
    medicineItems: filteredMedicines.value,
    serviceItems: filteredServices.value,
  })
}

watch(activeBranchId, () => {
  showFormModal.value = false
  showOpnameModal.value = false
  showSessionModal.value = false
  showSearchScanner.value = false
  editingItem.value = null
  opnameItem.value = null
  hasDraftSession.value = false
  activeCashierName.value = 'staff'
  stockFilter.value = 'all'
  searchQuery.value = ''
  visibleCount.value = PAGE_SIZE
  fetchAll()
})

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
      <button
        type="button"
        class="opacity-80 hover:opacity-100"
        @click="errorMsg = null"
      >
        <X class="h-4 w-4" />
      </button>
    </div>
    <div
      v-if="successMsg"
      class="fixed top-4 right-4 z-[60] max-w-sm rounded-lg border border-border bg-primary text-primary-foreground px-4 py-3 text-sm shadow-lg flex items-start gap-3"
    >
      <span class="flex-1 break-words">{{ successMsg }}</span>
      <button
        type="button"
        class="opacity-80 hover:opacity-100"
        @click="successMsg = null"
      >
        <X class="h-4 w-4" />
      </button>
    </div>

    <div
      class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
    >
      <div>
        <h1 class="text-2xl font-semibold tracking-tight">
          Products & Stock Opname
        </h1>
        <p class="text-sm text-muted-foreground">
          Kelola stok fisik, barcode kemasan, sesi opname, obat klinik, dan jasa
          — Outlet:
          <strong class="text-foreground">{{ activeBranch.name }}</strong>.
        </p>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <Button
          :variant="hasDraftSession ? 'default' : 'outline'"
          class="gap-1.5"
          @click="showSessionModal = true"
        >
          <ClipboardList class="h-4 w-4" />
          <span>{{ hasDraftSession ? 'Lanjutkan Opname' : 'Sesi Opname' }}</span>
          <Badge
            v-if="hasDraftSession"
            variant="secondary"
            class="text-[10px] px-1.5 py-0"
          >
            Draft
          </Badge>
        </Button>
        <Button
          v-if="activeTab !== 'history'"
          variant="outline"
          class="gap-1.5"
          @click="handleExportCsv"
        >
          <Download class="h-4 w-4" />
          <span>Export CSV</span>
        </Button>
        <Button class="gap-1.5" @click="openCreate">
          <Plus class="h-4 w-4" />
          <span>
            Tambah
            {{
              formActiveTab === 'retail'
                ? 'Produk'
                : formActiveTab === 'medicine'
                  ? 'Obat'
                  : 'Jasa'
            }}
          </span>
        </Button>
      </div>
    </div>

    <div class="flex flex-col md:flex-row md:items-center justify-between gap-3">
      <div class="flex flex-wrap items-center gap-2">
        <div
          class="inline-flex rounded-md border border-border p-1 bg-muted/40 w-fit"
        >
          <button
            v-for="tab in ([
              { key: 'retail', label: 'Retail' },
              { key: 'medicine', label: 'Obat Klinik' },
              { key: 'service', label: 'Jasa' },
              { key: 'history', label: 'Riwayat Opname' },
            ] as const)"
            :key="tab.key"
            type="button"
            class="px-3 py-1.5 text-sm font-medium rounded-sm transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
            :class="
              activeTab === tab.key
                ? 'bg-background text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            "
            @click="activeTab = tab.key"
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

      <div
        v-if="activeTab !== 'history'"
        class="flex items-center gap-2 w-full md:w-auto"
      >
        <div class="relative flex-1 md:w-64">
          <Search
            class="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            v-model="searchQuery"
            placeholder="Cari nama, SKU, atau barcode..."
            class="pl-9"
          />
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          class="h-9 gap-1.5 shrink-0"
          @click="showSearchScanner = true"
        >
          <ScanBarcode class="h-4 w-4" />
          <span>Scan</span>
        </Button>
      </div>
    </div>

    <StockOpnameHistoryPanel
      v-if="activeTab === 'history'"
      :retail-products="retailProducts"
      :clinic-medicines="clinicMedicines"
      :refresh-key="historyRefreshKey"
      @error="(m) => (errorMsg = m)"
    />

    <ProductCatalogTable
      v-else
      :active-tab="activeTab"
      :branch-name="activeBranch.name"
      :loading="loading"
      :total="activeTotal"
      :visible-count="visibleCount"
      :retail-items="pagedRetail"
      :medicine-items="pagedMedicines"
      :service-items="pagedServices"
      :format-money="formatIDR"
      @edit="openEdit"
      @opname="openOpname"
      @delete="deleteItem"
      @load-more="visibleCount += PAGE_SIZE"
    />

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
      @saved="
        (msg) => {
          showSuccess(msg)
          fetchAll()
        }
      "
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
      @finalized="
        (msg) => {
          showSuccess(msg)
          fetchAll()
          activeTab = 'history'
        }
      "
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