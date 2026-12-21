<script setup lang="ts">
import { Minus, Package, Pill, Plus, Trash2 } from 'lucide-vue-next'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { SessionItemDraft } from '@/types/opname'

const props = defineProps<{
  row: SessionItemDraft
  liveStock: number
  hasConflict: boolean
  projectedTarget: number
  diff: number
}>()

const emit = defineEmits<{
  (e: 'adjust', delta: number): void
  (e: 'updateStock', raw: string): void
  (e: 'updateReason', val: string): void
  (e: 'commit'): void
  (e: 'remove'): void
}>()

const onStockInput = (ev: Event) => {
  emit('updateStock', (ev.target as HTMLInputElement).value)
}

const onReasonInput = (ev: Event) => {
  emit('updateReason', (ev.target as HTMLInputElement).value)
}

const step = () => (props.row.item_type === 'medicine' ? 0.5 : 1)
</script>

<template>
  <div
    class="rounded-lg border p-3 space-y-2 transition-colors"
    :class="
      diff !== 0 && !row.reason.trim()
        ? 'border-destructive/50 bg-destructive/5'
        : hasConflict
          ? 'border-amber-500/40 bg-amber-500/5'
          : 'border-border bg-card'
    "
  >
    <div class="flex flex-col md:flex-row md:items-center gap-3">
      <div class="flex-1 min-w-0 space-y-0.5">
        <div class="flex items-center gap-2 flex-wrap">
          <Package
            v-if="row.item_type === 'retail'"
            class="h-3.5 w-3.5 text-muted-foreground shrink-0"
          />
          <Pill v-else class="h-3.5 w-3.5 text-muted-foreground shrink-0" />
          <span class="font-medium text-sm">{{ row.item_name }}</span>
          <Badge variant="outline" class="text-[10px]">
            {{ row.item_type === 'retail' ? 'Retail' : 'Obat' }}
          </Badge>
          <span v-if="row.barcode_snapshot" class="font-mono text-[10px] text-muted-foreground">
            {{ row.barcode_snapshot }}
          </span>
        </div>
        <div class="text-[11px] text-muted-foreground flex flex-wrap gap-x-3 gap-y-0.5">
          <span>
            Awal: <strong class="text-foreground">{{ row.system_stock_at_start }} {{ row.unit }}</strong>
          </span>
          <span v-if="hasConflict" class="text-amber-700 dark:text-amber-300 font-medium">
            Live: {{ liveStock }} {{ row.unit }} &rarr; Hasil akhir: {{ projectedTarget }} {{ row.unit }}
          </span>
        </div>
      </div>

      <div class="flex items-center gap-2 shrink-0">
        <div class="flex items-center gap-1">
          <Button
            type="button"
            variant="outline"
            size="icon"
            class="h-8 w-8"
            @click="emit('adjust', -step())"
          >
            <Minus class="h-3.5 w-3.5" />
          </Button>
          <Input
            :model-value="row.physical_stock"
            type="number"
            min="0"
            :step="row.item_type === 'medicine' ? '0.01' : '1'"
            class="h-8 w-20 text-center font-mono text-sm"
            @input="onStockInput"
            @blur="emit('commit')"
          />
          <Button
            type="button"
            variant="outline"
            size="icon"
            class="h-8 w-8"
            @click="emit('adjust', step())"
          >
            <Plus class="h-3.5 w-3.5" />
          </Button>
        </div>

        <Badge
          :variant="diff < 0 ? 'destructive' : diff > 0 ? 'default' : 'secondary'"
          class="min-w-[64px] justify-center font-mono text-[11px]"
        >
          {{ diff > 0 ? `+${diff}` : diff }} {{ row.unit }}
        </Badge>

        <Button
          type="button"
          variant="ghost"
          size="icon"
          class="h-8 w-8 text-destructive hover:text-destructive"
          @click="emit('remove')"
        >
          <Trash2 class="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>

    <div v-if="diff !== 0 || row.reason" class="flex items-center gap-2">
      <Input
        :model-value="row.reason"
        :placeholder="
          diff !== 0
            ? 'Alasan selisih wajib diisi (rusak, hilang, salah input, bonus)...'
            : 'Catatan opsional'
        "
        class="h-8 text-xs bg-background"
        :class="diff !== 0 && !row.reason.trim() ? 'border-destructive focus-visible:ring-destructive' : ''"
        @input="onReasonInput"
        @blur="emit('commit')"
      />
    </div>
  </div>
</template>