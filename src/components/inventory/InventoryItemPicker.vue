<script setup lang="ts">
import { computed, ref } from 'vue'
import { Package, Pill, Plus, Search } from 'lucide-vue-next'
import type { InventoryCatalogOption, InventoryItemType } from '@/types/inventory'
import { Input } from '@/components/ui/input'

const props = defineProps<{
  items: InventoryCatalogOption[]
  disabled?: boolean
}>()

const emit = defineEmits<{
  (e: 'select', item: InventoryCatalogOption): void
}>()

const filterType = ref<'all' | InventoryItemType>('all')
const query = ref('')

const filtered = computed(() => {
  const q = query.value.trim().toLowerCase()
  return props.items
    .filter((item) => {
      if (filterType.value !== 'all' && item.item_type !== filterType.value) return false
      if (!q) return true
      return (
        item.name.toLowerCase().includes(q) ||
        (item.sku ?? '').toLowerCase().includes(q) ||
        (item.barcode ?? '').toLowerCase().includes(q)
      )
    })
    .slice(0, 12)
})

const handleSelect = (item: InventoryCatalogOption) => {
  emit('select', item)
  query.value = ''
}
</script>

<template>
  <div class="space-y-2">
    <div class="flex flex-col sm:flex-row gap-2">
      <div class="inline-flex rounded-md border border-border p-0.5 bg-muted/40 w-fit shrink-0">
        <button
          type="button"
          class="px-2.5 py-1 text-xs font-medium rounded-sm transition-colors"
          :class="filterType === 'all' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'"
          @click="filterType = 'all'"
        >
          Semua
        </button>
        <button
          type="button"
          class="px-2.5 py-1 text-xs font-medium rounded-sm transition-colors"
          :class="filterType === 'retail' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'"
          @click="filterType = 'retail'"
        >
          Retail
        </button>
        <button
          type="button"
          class="px-2.5 py-1 text-xs font-medium rounded-sm transition-colors"
          :class="filterType === 'medicine' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'"
          @click="filterType = 'medicine'"
        >
          Obat Klinik
        </button>
      </div>

      <div class="relative flex-1">
        <Search class="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
        <Input
          v-model="query"
          placeholder="Cari nama barang, SKU, atau barcode untuk ditambahkan..."
          class="pl-9 h-9 text-sm"
          :disabled="disabled"
        />
      </div>
    </div>

    <div
      v-if="query.trim().length > 0"
      class="rounded-md border border-border bg-background divide-y divide-border max-h-64 overflow-y-auto shadow-sm"
    >
      <div v-if="filtered.length === 0" class="px-3 py-4 text-xs text-muted-foreground text-center">
        Barang tidak ditemukan di cabang aktif.
      </div>
      <button
        v-for="item in filtered"
        :key="`${item.item_type}:${item.reference_id}`"
        type="button"
        class="w-full px-3 py-2 text-left flex items-center justify-between gap-3 hover:bg-muted/60 transition-colors"
        :disabled="disabled"
        @click="handleSelect(item)"
      >
        <div class="flex items-center gap-2.5 min-w-0">
          <Package v-if="item.item_type === 'retail'" class="h-4 w-4 text-primary shrink-0" />
          <Pill v-else class="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <div class="min-w-0">
            <p class="text-sm font-medium truncate">{{ item.name }}</p>
            <p class="text-[11px] text-muted-foreground">
              {{ item.item_type === 'retail' ? 'Retail' : 'Obat Klinik' }}
              <span v-if="item.sku"> &bull; {{ item.sku }}</span>
              &bull; Stok: <strong class="text-foreground">{{ item.current_stock }} {{ item.unit }}</strong>
            </p>
          </div>
        </div>
        <span class="inline-flex items-center gap-1 text-xs font-medium text-primary shrink-0">
          <Plus class="h-3.5 w-3.5" />
          Tambah
        </span>
      </button>
    </div>
  </div>
</template>
