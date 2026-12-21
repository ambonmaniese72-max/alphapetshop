<script setup lang="ts">
import { barcodeMatchesQuery } from '@/utils/barcode'
import { ref, computed, watch } from 'vue'
import type { RetailProduct, ClinicMedicine, ServiceItem } from '@/types/database'
import type { CatalogTab, PosCartItem } from '@/types/pos'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Search, Package, Pill, Scissors, ScanBarcode } from 'lucide-vue-next'

const props = withDefaults(
  defineProps<{
    catalogTab: CatalogTab
    searchQuery: string
    loading: boolean
    retailProducts: RetailProduct[]
    clinicMedicines: ClinicMedicine[]
    services: ServiceItem[]
    formatMoney: (val: number) => string
    pageSize?: number
  }>(),
  {
    pageSize: 24,
  }
)

const emit = defineEmits<{
  (e: 'update:catalogTab', tab: CatalogTab): void
  (e: 'update:searchQuery', q: string): void
  (e: 'search-enter'): void
  (e: 'open-scanner'): void
  (e: 'add-item', item: Omit<PosCartItem, 'qty' | 'subtotal'>, defaultQty: number): void
}>()

const visibleCount = ref(props.pageSize)

watch(
  () => [props.catalogTab, props.searchQuery],
  () => {
    visibleCount.value = props.pageSize
  }
)

const safeStock = (val: number) => Math.max(0, Number(val || 0))

const filteredRetail = computed(() => {
  const q = props.searchQuery.toLowerCase().trim()
  return q
    ? props.retailProducts.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          (p.sku ?? '').toLowerCase().includes(q) ||
          barcodeMatchesQuery((p as any).barcode, q)
      )
    : props.retailProducts
})

const filteredMedicines = computed(() => {
  const q = props.searchQuery.toLowerCase().trim()
  return q
    ? props.clinicMedicines.filter(
        (m) => m.name.toLowerCase().includes(q) || barcodeMatchesQuery((m as any).barcode, q)
      )
    : props.clinicMedicines
})

const filteredServices = computed(() => {
  const q = props.searchQuery.toLowerCase().trim()
  return q ? props.services.filter((s) => s.name.toLowerCase().includes(q)) : props.services
})

const pagedRetail = computed(() => filteredRetail.value.slice(0, visibleCount.value))
const pagedMedicines = computed(() => filteredMedicines.value.slice(0, visibleCount.value))
const pagedServices = computed(() => filteredServices.value.slice(0, visibleCount.value))

const activeTotalCount = computed(() => {
  if (props.catalogTab === 'retail') return filteredRetail.value.length
  if (props.catalogTab === 'medicine') return filteredMedicines.value.length
  return filteredServices.value.length
})

const hasMore = computed(() => visibleCount.value < activeTotalCount.value)
</script>

<template>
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
          type="button"
          @click="emit('update:catalogTab', tab.key)"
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
            :model-value="searchQuery"
            placeholder="Cari nama, SKU, atau barcode..."
            class="pl-9"
            @update:model-value="(v) => emit('update:searchQuery', String(v ?? ''))"
            @keydown.enter.prevent="emit('search-enter')"
          />
        </div>
        <Button type="button" variant="outline" size="sm" class="h-9 gap-1.5 shrink-0" @click="emit('open-scanner')">
          <ScanBarcode class="h-4 w-4" />
          <span>Scan</span>
        </Button>
      </div>
    </div>

    <div v-if="loading" class="text-sm text-muted-foreground py-8">Loading catalog...</div>

    <template v-else>
      <div v-if="catalogTab === 'retail'" class="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <button
          v-for="item in pagedRetail"
          :key="item.id"
          type="button"
          @click="emit('add-item', { item_type: 'retail', reference_id: item.id, description: item.name, unit: item.unit, unit_price: item.selling_price }, 1)"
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
          <p class="text-sm font-semibold pt-0.5 text-primary">{{ formatMoney(item.selling_price) }}</p>
        </button>
      </div>

      <div v-else-if="catalogTab === 'medicine'" class="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <button
          v-for="item in pagedMedicines"
          :key="item.id"
          type="button"
          @click="emit('add-item', { item_type: 'medicine', reference_id: item.id, description: item.name, unit: item.base_unit, unit_price: item.unit_price }, 0.5)"
          class="text-left rounded-lg border border-border bg-card p-3 hover:border-primary/60 hover:bg-muted/50 transition-colors space-y-1.5"
        >
          <div class="h-7 w-7 rounded-md bg-secondary text-secondary-foreground flex items-center justify-center">
            <Pill class="h-4 w-4" />
          </div>
          <p class="font-medium text-sm line-clamp-2 pt-0.5">{{ item.name }}</p>
          <p class="text-xs text-muted-foreground">Stock: {{ safeStock(item.current_stock) }} {{ item.base_unit }}</p>
          <p class="text-sm font-semibold pt-0.5 text-primary">{{ formatMoney(item.unit_price) }} / {{ item.base_unit }}</p>
        </button>
      </div>

      <div v-else class="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <button
          v-for="item in pagedServices"
          :key="item.id"
          type="button"
          @click="emit('add-item', { item_type: 'service', reference_id: item.id, description: item.name, unit: 'service', unit_price: item.price, service_category: item.category ?? null }, 1)"
          class="text-left rounded-lg border border-border bg-card p-3 hover:border-primary/60 hover:bg-muted/50 transition-colors space-y-1.5"
        >
          <div class="h-7 w-7 rounded-md bg-accent text-accent-foreground flex items-center justify-center">
            <Scissors class="h-4 w-4" />
          </div>
          <p class="font-medium text-sm line-clamp-2 pt-0.5">{{ item.name }}</p>
          <p class="text-xs capitalize text-muted-foreground">{{ item.category }}</p>
          <p class="text-sm font-semibold pt-0.5 text-primary">{{ formatMoney(item.price) }}</p>
        </button>
      </div>

      <div v-if="hasMore" class="flex flex-col items-center gap-1 pt-2">
        <Button variant="outline" size="sm" @click="visibleCount += pageSize">
          Load More ({{ activeTotalCount - visibleCount }} remaining)
        </Button>
      </div>
      <p v-else class="text-center text-xs text-muted-foreground pt-1">
        Showing {{ activeTotalCount }} items
      </p>
    </template>
  </div>
</template>
