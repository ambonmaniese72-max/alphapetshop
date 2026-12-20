<script setup lang="ts">
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Minus, Plus, Trash2 } from 'lucide-vue-next'
import type { CommissionKind, PosCartItem, StaffOption } from '@/types/pos'
import {
  detectCommissionKind,
  getCommissionKindMeta,
  shouldAutoOpenCommission,
  sortStaffForCommissionKind,
} from '@/composables/usePosCommission'

const props = defineProps<{
  cart: PosCartItem[]
  employees: StaffOption[]
  formatMoney: (val: number) => string
}>()

const emit = defineEmits<{
  remove: [index: number]
  updateQty: [index: number, newQty: number]
  staffChange: [item: PosCartItem, staffId: string | null]
  rateInput: [item: PosCartItem, rate: number]
  amountInput: [item: PosCartItem, amount: number]
  commissionBlur: [item: PosCartItem]
  enableCommission: [item: PosCartItem]
  disableCommission: [item: PosCartItem]
}>()

const resolveKind = (item: PosCartItem): CommissionKind =>
  item.commission_kind ?? detectCommissionKind(item.item_type, item.description, item.service_category)

const staffOptionsFor = (item: PosCartItem) =>
  sortStaffForCommissionKind(props.employees, resolveKind(item))

const onStaffSelect = (item: PosCartItem, e: Event) => {
  const val = (e.target as HTMLSelectElement).value
  emit('staffChange', item, val || null)
}

const onRateChange = (item: PosCartItem, e: Event) => {
  const raw = (e.target as HTMLInputElement).value.trim()
  emit('rateInput', item, raw === '' ? 0 : Number(raw))
}

const onAmountChange = (item: PosCartItem, e: Event) => {
  const raw = (e.target as HTMLInputElement).value.trim()
  emit('amountInput', item, raw === '' ? 0 : Number(raw))
}

const selectAllOnFocus = (e: FocusEvent) => {
  ;(e.target as HTMLInputElement | null)?.select()
}
</script>

<template>
  <div
    v-if="cart.length === 0"
    class="py-6 text-center text-xs text-muted-foreground border border-dashed border-border rounded-md"
  >
    Click items on the left to add them to the bill.
  </div>
  <div v-else class="space-y-3 max-h-80 overflow-y-auto pr-1">
    <div
      v-for="(item, idx) in cart"
      :key="`${item.item_type}-${item.reference_id}`"
      class="flex flex-col gap-1.5 pb-2 border-b border-border last:border-0"
    >
      <div class="flex items-start justify-between gap-2">
        <div class="min-w-0 flex-1 space-y-0.5">
          <div class="flex flex-wrap items-center gap-1.5">
            <span class="text-sm font-medium leading-tight">{{ item.description }}</span>
            <span
              v-if="getCommissionKindMeta(resolveKind(item)).label"
              class="inline-flex items-center rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide"
              :class="getCommissionKindMeta(resolveKind(item)).badgeClass"
            >
              {{ getCommissionKindMeta(resolveKind(item)).label }}
            </span>
          </div>
        </div>
        <button
          type="button"
          class="text-muted-foreground hover:text-foreground shrink-0"
          title="Hapus item"
          @click="emit('remove', idx)"
        >
          <Trash2 class="h-3.5 w-3.5" />
        </button>
      </div>

      <div class="flex items-center justify-between gap-2">
        <div class="flex items-center gap-1">
          <Button
            variant="outline"
            size="icon"
            class="h-6 w-6"
            @click="emit('updateQty', idx, item.qty - (item.item_type === 'medicine' ? 0.25 : 1))"
          >
            <Minus class="h-3 w-3" />
          </Button>
          <Input
            :model-value="item.qty"
            type="number"
            step="0.01"
            class="h-6 w-14 text-center text-xs px-1"
            @update:model-value="(v) => emit('updateQty', idx, Number(v))"
          />
          <Button
            variant="outline"
            size="icon"
            class="h-6 w-6"
            @click="emit('updateQty', idx, item.qty + (item.item_type === 'medicine' ? 0.25 : 1))"
          >
            <Plus class="h-3 w-3" />
          </Button>
        </div>
        <span class="text-xs font-semibold">{{ formatMoney(item.subtotal) }}</span>
      </div>

      <div v-if="shouldAutoOpenCommission(resolveKind(item)) || item.show_commission" class="space-y-1.5 pt-1">
        <div class="flex items-center gap-1.5">
          <select
            :value="item.staff_id ?? ''"
            class="h-7 flex-1 min-w-0 rounded-md border px-2 text-[11px]"
            :class="
              shouldAutoOpenCommission(resolveKind(item)) && !item.staff_id
                ? 'border-amber-500 bg-amber-500/10'
                : 'border-input bg-background'
            "
            @change="onStaffSelect(item, $event)"
          >
            <option value="">{{ getCommissionKindMeta(resolveKind(item)).placeholder }}</option>
            <option
              v-for="s in staffOptionsFor(item)"
              :key="s.id"
              :value="s.id"
            >
              {{ s.name }} ({{ s.role }})
            </option>
          </select>
          <button
            v-if="!shouldAutoOpenCommission(resolveKind(item))"
            type="button"
            class="text-[10px] text-muted-foreground hover:text-destructive px-1"
            title="Hapus komisi item"
            @click="emit('disableCommission', item)"
          >
            ✕
          </button>
        </div>

        <div class="flex items-center gap-1.5">
          <div class="flex items-center rounded-md border border-input bg-background overflow-hidden w-24 shrink-0">
            <input
              :value="item.commission_rate ?? 0"
              type="number"
              min="0"
              max="100"
              step="0.5"
              placeholder="0"
              class="h-7 w-full bg-transparent px-2 text-[11px] text-right outline-none"
              aria-label="Persentase komisi"
              @focus="selectAllOnFocus"
              @input="onRateChange(item, $event)"
              @blur="emit('commissionBlur', item)"
            />
            <span class="pr-2 pl-0.5 text-[10px] text-muted-foreground">%</span>
          </div>
          <span class="text-[10px] text-muted-foreground">atau</span>
          <div class="flex items-center rounded-md border border-input bg-background overflow-hidden flex-1 min-w-0">
            <span class="pl-2 pr-0.5 text-[10px] text-muted-foreground">Rp</span>
            <input
              :value="item.commission_amount ?? 0"
              type="number"
              min="0"
              step="500"
              placeholder="0"
              class="h-7 w-full bg-transparent px-1.5 text-[11px] text-right outline-none"
              aria-label="Nominal komisi Rupiah"
              @focus="selectAllOnFocus"
              @input="onAmountChange(item, $event)"
              @blur="emit('commissionBlur', item)"
            />
          </div>
        </div>

        <p
          v-if="item.staff_id && (item.commission_amount || 0) > 0"
          class="text-[10px] font-medium text-emerald-600 dark:text-emerald-400"
        >
          Komisi: +{{ formatMoney(item.commission_amount || 0) }} ({{ item.commission_rate || 0 }}%)
        </p>
        <p
          v-else-if="shouldAutoOpenCommission(resolveKind(item)) && !item.staff_id"
          class="text-[10px] font-medium text-amber-600 dark:text-amber-400"
        >
          {{ getCommissionKindMeta(resolveKind(item)).hint }}
        </p>
      </div>
      <div v-else class="pt-0.5">
        <button
          type="button"
          class="text-[10px] text-muted-foreground hover:text-primary hover:underline"
          @click="emit('enableCommission', item)"
        >
          + Atur komisi staf
        </button>
      </div>
    </div>
  </div>
</template>