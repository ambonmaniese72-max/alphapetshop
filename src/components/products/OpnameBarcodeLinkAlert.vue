<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Link2, X } from 'lucide-vue-next'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { opnameItemKey, type CatalogEntry } from '@/types/opname'

const props = withDefaults(
  defineProps<{
    barcode: string
    candidates: CatalogEntry[]
    linking: boolean
    description?: string
    actionLabel?: string
  }>(),
  {
    description: 'Pilih produk yang sesuai untuk langsung menautkan barcode & memasukkannya ke hitungan.',
    actionLabel: 'Tautkan & Hitung',
  }
)

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'link', targetKey: string): void
}>()

const linkSearch = ref('')
const linkTargetKey = ref('')

watch(
  () => props.barcode,
  () => {
    linkSearch.value = ''
    linkTargetKey.value = ''
  }
)

const filteredCandidates = computed(() => {
  const q = linkSearch.value.toLowerCase().trim()
  return props.candidates
    .filter((c) => {
      if (!q) return true
      return (
        c.name.toLowerCase().includes(q) ||
        (c.sku ?? '').toLowerCase().includes(q) ||
        (c.barcode ?? '').toLowerCase().includes(q)
      )
    })
    .slice(0, 40)
})
</script>

<template>
  <div class="rounded-lg border border-amber-500/50 bg-amber-500/10 p-3 space-y-2">
    <div class="flex items-start justify-between gap-2">
      <div class="text-xs space-y-0.5">
        <p class="font-semibold text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
          <Link2 class="h-3.5 w-3.5" />
          <span>
            Barcode <span class="font-mono">{{ barcode }}</span> belum terdaftar
          </span>
        </p>
        <p class="text-muted-foreground">
          {{ description }}
        </p>
      </div>
      <button type="button" @click="emit('close')">
        <X class="h-4 w-4" />
      </button>
    </div>

    <div class="grid grid-cols-1 sm:grid-cols-12 gap-2">
      <Input
        v-model="linkSearch"
        placeholder="Filter nama produk/obat..."
        class="sm:col-span-4 h-8 text-xs bg-background"
      />
      <select
        v-model="linkTargetKey"
        class="sm:col-span-5 h-8 rounded-md border border-input bg-background px-2 text-xs"
      >
        <option value="">-- Pilih Produk / Obat --</option>
        <option
          v-for="c in filteredCandidates"
          :key="opnameItemKey(c.item_type, c.id)"
          :value="opnameItemKey(c.item_type, c.id)"
        >
          [{{ c.item_type === 'retail' ? 'Retail' : 'Obat' }}] {{ c.name }} ({{ c.current_stock }} {{ c.unit }})
        </option>
      </select>
      <Button
        type="button"
        size="sm"
        class="sm:col-span-3 h-8 text-xs gap-1"
        :disabled="!linkTargetKey || linking"
        @click="emit('link', linkTargetKey)"
      >
        <Link2 class="h-3.5 w-3.5" />
        <span>{{ linking ? 'Menautkan...' : actionLabel }}</span>
      </Button>
    </div>
  </div>
</template>