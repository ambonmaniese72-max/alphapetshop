<script setup lang="ts">
import type { CashierShift } from '@/components/billing/CashierShiftModal.vue'
import type { CashCategory, CashMovementRow, CashMovementType } from '@/types/finance'
import { formatRp, type FinanceText } from '@/utils/finance'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { ArrowDownCircle, ArrowUpCircle, Plus, Trash2, Wallet } from 'lucide-vue-next'

defineProps<{
  text: FinanceText
  loading: boolean
  savingMovement: boolean
  deletingId: string | null
  activeShift: CashierShift | null
  movements: CashMovementRow[]
  cashInTotal: number
  cashOutTotal: number
  netCashMovement: number
  categoryOptions: { value: CashCategory; label: string }[]
  movementType: CashMovementType
  movementCategory: CashCategory
  movementAmount: number
  movementDescription: string
  recordedBy: string
  categoryLabel: (cat: string) => string
  formatDateTime: (iso: string) => string
  showShiftBadgeLabel: (shiftId: string | null) => string
}>()

const emit = defineEmits<{
  (e: 'update:movementType', val: CashMovementType): void
  (e: 'update:movementCategory', val: CashCategory): void
  (e: 'update:movementAmount', val: number): void
  (e: 'update:movementDescription', val: string): void
  (e: 'update:recordedBy', val: string): void
  (e: 'submit'): void
  (e: 'delete', row: CashMovementRow): void
}>()
</script>

<template>
  <div class="space-y-4">
    <!-- Drawer Summary -->
    <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
      <Card>
        <CardContent class="p-4 flex items-center justify-between">
          <div>
            <p class="text-xs text-muted-foreground">{{ text.cashIn }}</p>
            <p class="text-lg font-bold text-emerald-600 dark:text-emerald-400">+{{ formatRp(cashInTotal) }}</p>
          </div>
          <ArrowDownCircle class="h-6 w-6 text-emerald-600 dark:text-emerald-400 opacity-80" />
        </CardContent>
      </Card>
      <Card>
        <CardContent class="p-4 flex items-center justify-between">
          <div>
            <p class="text-xs text-muted-foreground">{{ text.cashOut }}</p>
            <p class="text-lg font-bold text-destructive">-{{ formatRp(cashOutTotal) }}</p>
          </div>
          <ArrowUpCircle class="h-6 w-6 text-destructive opacity-80" />
        </CardContent>
      </Card>
      <Card>
        <CardContent class="p-4 flex items-center justify-between">
          <div>
            <p class="text-xs text-muted-foreground">{{ text.netCash }}</p>
            <p
              class="text-lg font-bold"
              :class="netCashMovement < 0 ? 'text-destructive' : netCashMovement > 0 ? 'text-emerald-600 dark:text-emerald-400' : ''"
            >
              {{ netCashMovement > 0 ? `+${formatRp(netCashMovement)}` : formatRp(netCashMovement) }}
            </p>
          </div>
          <Wallet class="h-6 w-6 text-muted-foreground opacity-80" />
        </CardContent>
      </Card>
    </div>

    <!-- Form Kas Masuk / Keluar -->
    <Card>
      <CardHeader class="pb-3">
        <CardTitle class="text-base">{{ text.formTitle }}</CardTitle>
        <p class="text-xs text-muted-foreground">
          <template v-if="activeShift">
            {{ text.linkedShiftHint }} <span class="font-semibold text-foreground">{{ activeShift.opened_by }}</span>
            ({{ formatDateTime(activeShift.opened_at) }})
          </template>
          <template v-else>{{ text.unlinkedShiftHint }}</template>
        </p>
      </CardHeader>
      <CardContent>
        <form class="grid grid-cols-1 md:grid-cols-12 gap-3 items-end" @submit.prevent="emit('submit')">
          <div class="md:col-span-3 space-y-1">
            <label class="text-xs font-medium">{{ text.typeLabel }}</label>
            <div class="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                class="h-9 inline-flex items-center justify-center gap-1 rounded-md border px-2 text-xs font-medium whitespace-nowrap transition-colors"
                :class="movementType === 'cash_in' ? 'bg-emerald-600 border-emerald-600 text-white' : 'border-input bg-background text-muted-foreground hover:text-foreground'"
                @click="emit('update:movementType', 'cash_in')"
              >
                <ArrowDownCircle class="h-3.5 w-3.5 shrink-0" />
                <span>{{ text.cashIn }}</span>
              </button>
              <button
                type="button"
                class="h-9 inline-flex items-center justify-center gap-1 rounded-md border px-2 text-xs font-medium whitespace-nowrap transition-colors"
                :class="movementType === 'cash_out' ? 'bg-red-600 border-red-600 text-white' : 'border-input bg-background text-muted-foreground hover:text-foreground'"
                @click="emit('update:movementType', 'cash_out')"
              >
                <ArrowUpCircle class="h-3.5 w-3.5 shrink-0" />
                <span>{{ text.cashOut }}</span>
              </button>
            </div>
          </div>

          <div class="md:col-span-2 space-y-1">
            <label class="text-xs font-medium">{{ text.categoryLabel }}</label>
            <select
              :value="movementCategory"
              class="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm shadow-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              @change="emit('update:movementCategory', ($event.target as HTMLSelectElement).value as CashCategory)"
            >
              <option v-for="opt in categoryOptions" :key="opt.value" :value="opt.value">
                {{ opt.label }}
              </option>
            </select>
          </div>

          <div class="md:col-span-2 space-y-1">
            <label class="text-xs font-medium">{{ text.amountLabel }}</label>
            <Input
              :model-value="movementAmount"
              type="number"
              min="1"
              step="1"
              required
              @update:model-value="emit('update:movementAmount', Number($event || 0))"
            />
          </div>

          <div class="md:col-span-3 space-y-1">
            <label class="text-xs font-medium">{{ text.descLabel }}</label>
            <Input
              :model-value="movementDescription"
              :placeholder="text.descPlaceholder"
              required
              @update:model-value="emit('update:movementDescription', String($event ?? ''))"
            />
          </div>

          <div class="md:col-span-2 space-y-1">
            <label class="text-xs font-medium">{{ text.recordedByLabel }}</label>
            <Input
              :model-value="recordedBy"
              placeholder="Kasir"
              required
              @update:model-value="emit('update:recordedBy', String($event ?? ''))"
            />
          </div>

          <div class="md:col-span-12 flex justify-end pt-1">
            <Button type="submit" size="sm" class="gap-1.5" :disabled="savingMovement">
              <Plus class="h-4 w-4" />
              <span>{{ savingMovement ? text.saving : text.saveMovement }}</span>
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>

    <!-- Ledger Table -->
    <Card>
      <CardHeader class="pb-2">
        <CardTitle class="text-base">{{ text.ledgerTitle }}</CardTitle>
      </CardHeader>
      <CardContent>
        <div v-if="!loading && movements.length === 0" class="py-8 text-center text-sm text-muted-foreground">
          {{ text.emptyMovements }}
        </div>
        <div v-else class="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{{ text.colTime }}</TableHead>
                <TableHead>{{ text.colType }}</TableHead>
                <TableHead>{{ text.colCategory }}</TableHead>
                <TableHead>{{ text.colDesc }}</TableHead>
                <TableHead>{{ text.colBy }}</TableHead>
                <TableHead>{{ text.colShift }}</TableHead>
                <TableHead class="text-right">{{ text.colAmount }}</TableHead>
                <TableHead class="text-right">{{ text.colAction }}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow v-for="m in movements" :key="m.id">
                <TableCell class="text-xs whitespace-nowrap">{{ formatDateTime(m.occurred_at) }}</TableCell>
                <TableCell>
                  <Badge :variant="m.movement_type === 'cash_in' ? 'secondary' : 'destructive'" class="text-[10px]">
                    {{ m.movement_type === 'cash_in' ? text.cashIn : text.cashOut }}
                  </Badge>
                </TableCell>
                <TableCell class="text-xs whitespace-nowrap">{{ categoryLabel(m.category) }}</TableCell>
                <TableCell class="text-sm font-medium">{{ m.description }}</TableCell>
                <TableCell class="text-xs">{{ m.recorded_by }}</TableCell>
                <TableCell class="text-xs text-muted-foreground whitespace-nowrap">
                  {{ showShiftBadgeLabel(m.shift_id) }}
                </TableCell>
                <TableCell
                  class="text-right font-mono text-xs font-semibold whitespace-nowrap"
                  :class="m.movement_type === 'cash_in' ? 'text-emerald-600 dark:text-emerald-400' : 'text-destructive'"
                >
                  {{ m.movement_type === 'cash_in' ? `+${formatRp(Number(m.amount))}` : `-${formatRp(Number(m.amount))}` }}
                </TableCell>
                <TableCell class="text-right">
                  <Button
                    size="icon"
                    variant="ghost"
                    class="h-8 w-8 text-destructive hover:text-destructive"
                    :disabled="deletingId === m.id"
                    @click="emit('delete', m)"
                  >
                    <Trash2 class="h-3.5 w-3.5" />
                  </Button>
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  </div>
</template>
