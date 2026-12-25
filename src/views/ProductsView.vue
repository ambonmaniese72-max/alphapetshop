<script setup lang="ts">
import { normalizeBarcode, isBarcodeMatch, barcodeMatchesQuery } from '@/utils/barcode'
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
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
import { cachedFetch, getCached, invalidateCache } from '@/lib/globalCache'
import { useActiveBranch } from '@/composables/useActiveBranch'
import type { ClinicMedicine, RetailProduct, ServiceItem } from '@/types/database'
import ProductCatalogTable from '@/components/products/ProductCatalogTable.vue'
import ProductFormModal from '@/components/products/ProductFormModal.vue'
import StockOpnameModal from '@/components/products/StockOpnameModal.vue'
import StockOpnameSessionModal from '@/components/products/StockOpnameSessionModal.vue'
import StockOpnameHistoryPanel from '@/components/products/StockOpnameHistoryPanel.vue'
import OpnameBarcodeLinkAlert from '@/components/products/OpnameBarcodeLinkAlert.vue'
import { opnameItemKey, type CatalogEntry } from '@/types/opname'
import BarcodeScannerModal from '@/components/common/BarcodeScannerModal.vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { exportProductsCsv, formatIDR } from '@/utils/productsCsv'

type TabKey = 'retail' | 'medicine' | 'service' | 'history'
type StockFilter = 'all' | 'low' | 'empty'

const PAGE_SIZE = 30

const VALID_TABS: TabKey[] = ['retail', 'medicine', 'service', 'history']
const route = useRoute()
const router = useRouter()
const { activeBranchId, activeBranch } = useActiveBranch()

const parseTab = (v: unknown): TabKey =>
  typeof v === 'string' && VALID_TABS.includes(v as TabKey) ? (v as TabKey) : 'retail'
const activeTab = ref<TabKey>(parseTab(route.query.tab))
const setTab = (tab: TabKey) => {
  activeTab.value = tab
  if (route.query.tab !== tab) router.replace({ path: '/products', query: { ...route.query, tab } })
}
watch(() => route.query.tab, (v) => {
  const parsed = parseTab(v)
  if (activeTab.value !== parsed) activeTab.value = parsed
})

const unregisteredBarcode = ref<string | null>(null)
const linkingBarcode = ref(false)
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

interface ProductsCatalogCache {
  retailProducts: RetailProduct[]
  clinicMedicines: ClinicMedicine[]
  services: ServiceItem[]
}

interface ProductsMetaCache {
  hasDraftSession: boolean
  activeCashierName: string
}

const fetchMeta = async (force = false) => {
  const seq = ++metaSeq
  const branch = activeBranchId.value
  const cacheKey = `products:${branch}:meta`
  try {
    const data = await cachedFetch<ProductsMetaCache>(
      cacheKey,
      async () => {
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
        if (draftRes.error) throw draftRes.error
        if (shiftRes.error) throw shiftRes.error
        return {
          hasDraftSession: Boolean(draftRes.data?.id),
          activeCashierName: shiftRes.data?.opened_by || 'staff',
        }
      },
      {
        staleMs: 30_000,
        force,
        onBackgroundUpdate: (fresh: ProductsMetaCache) => {
          if (seq !== metaSeq || branch !== activeBranchId.value) return
          hasDraftSession.value = fresh.hasDraftSession
          activeCashierName.value = fresh.activeCashierName
        },
      }
    )
    if (seq !== metaSeq || branch !== activeBranchId.value) return
    hasDraftSession.value = data.hasDraftSession
    activeCashierName.value = data.activeCashierName
  } catch {
    // Pertahankan nilai meta sebelumnya bila fetch gagal
  }
}

const fetchAll = async (force = false, bumpHistory = false) => {
  const seq = ++fetchSeq
  const branch = activeBranchId.value
  const cacheKey = `products:${branch}:catalog`
  const hasCache = !force && Boolean(getCached<ProductsCatalogCache>(cacheKey))
  if (!hasCache) loading.value = true
  errorMsg.value = null
  try {
    const data = await cachedFetch<ProductsCatalogCache>(
      cacheKey,
      async () => {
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
        if (rRes.error) throw rRes.error
        if (mRes.error) throw mRes.error
        if (sRes.error) throw sRes.error
        return {
          retailProducts: (rRes.data ?? []) as RetailProduct[],
          clinicMedicines: (mRes.data ?? []) as ClinicMedicine[],
          services: (sRes.data ?? []) as ServiceItem[],
        }
      },
      {
        staleMs: 60_000,
        force,
        onBackgroundUpdate: (fresh: ProductsCatalogCache) => {
          if (seq !== fetchSeq || branch !== activeBranchId.value) return
          retailProducts.value = fresh.retailProducts
          clinicMedicines.value = fresh.clinicMedicines
          services.value = fresh.services
        },
      }
    )
    if (seq !== fetchSeq || branch !== activeBranchId.value) return
    retailProducts.value = data.retailProducts
    clinicMedicines.value = data.clinicMedicines
    services.value = data.services
    await fetchMeta(force)
    if (seq !== fetchSeq || branch !== activeBranchId.value) return
    if (bumpHistory) historyRefreshKey.value += 1
  } catch (err: any) {
    if (seq !== fetchSeq || branch !== activeBranchId.value) return
    errorMsg.value = err?.message || 'Gagal memuat data'
  } finally {
    if (seq === fetchSeq) loading.value = false
  }
}

const refreshCatalog = (bumpHistory = false) => {
  invalidateCache(`products:${activeBranchId.value}:catalog`)
  return fetchAll(true, bumpHistory)
}

const refreshMeta = () => {
  invalidateCache(`products:${activeBranchId.value}:meta`)
  return fetchMeta(true)
}

const refreshAfterOpname = () => {
  invalidateCache(`products:${activeBranchId.value}:`)
  return fetchAll(true, true)
}

const matchesStock = (stock: number, minStock: number) => {
  if (stockFilter.value === 'empty') return stock <= 0
  if (stockFilter.value === 'low') return stock > 0 && stock <= minStock
  return true
}

const filteredRetail = computed(() => {
  const q = searchQuery.value.toLowerCase().trim()
  return retailProducts.value.filter((p) => {
    const okSearch =
      !q ||
      p.name.toLowerCase().includes(q) ||
      (p.sku ?? '').toLowerCase().includes(q) ||
      barcodeMatchesQuery((p as any).barcode, q) ||
      p.category.toLowerCase().includes(q)
    return okSearch && matchesStock(p.current_stock, p.min_stock)
  })
})

const filteredMedicines = computed(() => {
  const q = searchQuery.value.toLowerCase().trim()
  return clinicMedicines.value.filter((m) => {
    const okSearch = !q || m.name.toLowerCase().includes(q) || barcodeMatchesQuery((m as any).barcode, q)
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
  if (activeTab.value === 'history') setTab('retail')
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
  const lower = normalizeBarcode(code)

  const selectRetail = (item: (typeof retailProducts.value)[number]) => {
    unregisteredBarcode.value = null
    setTab('retail')
    stockFilter.value = 'all'
    searchQuery.value = code
    showSuccess(`Ditemukan di Retail: ${item.name}`)
  }
  const selectMed = (item: (typeof clinicMedicines.value)[number]) => {
    unregisteredBarcode.value = null
    setTab('medicine')
    stockFilter.value = 'all'
    searchQuery.value = code
    showSuccess(`Ditemukan di Obat Klinik: ${item.name}`)
  }

  const retailExact = retailProducts.value.find((p) => normalizeBarcode((p as any).barcode) === lower)
  if (retailExact) return selectRetail(retailExact)

  const medExact = clinicMedicines.value.find((m) => normalizeBarcode((m as any).barcode) === lower)
  if (medExact) return selectMed(medExact)

  const retailNorm = retailProducts.value.find((p) => isBarcodeMatch((p as any).barcode, lower))
  if (retailNorm) return selectRetail(retailNorm)

  const medNorm = clinicMedicines.value.find((m) => isBarcodeMatch((m as any).barcode, lower))
  if (medNorm) return selectMed(medNorm)

  const retailSku = retailProducts.value.find((p) => p.sku && normalizeBarcode(p.sku) === lower)
  if (retailSku) return selectRetail(retailSku)

  unregisteredBarcode.value = code
  searchQuery.value = code
  errorMsg.value = `Barcode "${code}" belum terdaftar di produk maupun obat.`
}

const catalogEntries = computed<CatalogEntry[]>(() => [
  ...retailProducts.value.map((p) => ({
    item_type: 'retail' as const,
    id: p.id, name: p.name, sku: p.sku ?? null,
    barcode: (p as any).barcode ?? null, unit: p.unit,
    current_stock: Number(p.current_stock || 0),
  })),
  ...clinicMedicines.value.map((m) => ({
    item_type: 'medicine' as const,
    id: m.id, name: m.name, sku: null,
    barcode: (m as any).barcode ?? null, unit: m.base_unit,
    current_stock: Number(m.current_stock || 0),
  })),
])

const linkUnregisteredBarcode = async (targetKey: string) => {
  const code = unregisteredBarcode.value?.trim()
  if (!code || !targetKey) return
  const entry = catalogEntries.value.find((c) => opnameItemKey(c.item_type, c.id) === targetKey)
  if (!entry) return
  const branch = activeBranchId.value
  const table = entry.item_type === 'retail' ? 'retail_products' : 'clinic_medicines'
  linkingBarcode.value = true
  errorMsg.value = null
  try {
    const { error } = await supabase.from(table).update({ barcode: code }).eq('id', entry.id).eq('branch_id', branch)
    if (error) throw error
    invalidateCache(`products:${branch}:catalog`)
    if (branch !== activeBranchId.value) return
    unregisteredBarcode.value = null
    await fetchAll(true)
    setTab(entry.item_type)
    stockFilter.value = 'all'
    searchQuery.value = code
    showSuccess(`Barcode "${code}" ditautkan ke ${entry.name}.`)
  } catch (err: any) {
    errorMsg.value = err?.code === '23505'
      ? 'Barcode sudah dipakai produk/obat lain di outlet ini.'
      : err?.message || 'Gagal menautkan barcode.'
  } finally {
    linkingBarcode.value = false
  }
}

const deleteItem = async (id: string) => {
  if (activeTab.value === 'history') return
  if (!confirm('Hapus item ini?')) return
  const branch = activeBranchId.value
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
      .eq('branch_id', branch)
    if (error) throw error
    invalidateCache(`products:${branch}:catalog`)
    if (branch !== activeBranchId.value) return
    await fetchAll(true)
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

watch(activeBranchId, (newBranch) => {
  showFormModal.value = false
  showOpnameModal.value = false
  showSessionModal.value = false
  showSearchScanner.value = false
  unregisteredBarcode.value = null
  editingItem.value = null
  opnameItem.value = null
  if (!getCached<ProductsCatalogCache>(`products:${newBranch}:catalog`)) {
    retailProducts.value = []
    clinicMedicines.value = []
    services.value = []
  }
  if (!getCached<ProductsMetaCache>(`products:${newBranch}:meta`)) {
    hasDraftSession.value = false
    activeCashierName.value = 'staff'
  }
  stockFilter.value = 'all'
  searchQuery.value = ''
  visibleCount.value = PAGE_SIZE
  fetchAll(false, true)
})

onMounted(() => fetchAll())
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
            @click="setTab(tab.key)"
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

    <OpnameBarcodeLinkAlert
      v-if="unregisteredBarcode && activeTab !== 'history'"
      :barcode="unregisteredBarcode"
      :candidates="catalogEntries"
      :linking="linkingBarcode"
      description="Pilih produk atau obat untuk menyimpan barcode ini sekali saja."
      action-label="Tautkan Barcode"
      @close="unregisteredBarcode = null"
      @link="linkUnregisteredBarcode"
    />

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
      @saved="refreshCatalog()"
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
          refreshCatalog(true)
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
      @catalog-updated="refreshCatalog()"
      @draft-changed="refreshMeta()"
      @finalized="
        (msg) => {
          showSuccess(msg)
          refreshAfterOpname()
          setTab('history')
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