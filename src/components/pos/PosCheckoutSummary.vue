<script setup lang="ts">
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { PauseCircle, Wallet } from 'lucide-vue-next'

defineProps<{
  cartCount: number
  saving: boolean
  activeDraftStatus: 'draft' | 'unpaid' | 'partial' | null
  activeDraftPaidAmount: number
  discountType: 'amount' | 'percent'
  discountValue: number
  discountTotal: number
  cartTotal: number
  remainingDue: number
  totalCommission: number
  unassignedAutoCommissionCount: number
  isOverpaid: boolean
  paymentMode: 'full' | 'deposit'
  depositAmount: number
  depositNotes: string
  effectivePaymentAmount: number
  projectedRemainingBalance: number
  hasCustomer: boolean
  paymentMethod: 'cash' | 'qris' | 'transfer' | 'card'
  amountReceived: number
  cashChange: number
  primaryActionLabel: string
  formatMoney: (val: number) => string
}>()

const emit = defineEmits<{
  (e: 'update:discountType', val: 'amount' | 'percent'): void
  (e: 'update:discountValue', val: number): void
  (e: 'update:paymentMode', val: 'full' | 'deposit'): void
  (e: 'update:depositAmount', val: number): void
  (e: 'update:depositNotes', val: string): void
  (e: 'update:paymentMethod', val: 'cash' | 'qris' | 'transfer' | 'card'): void
  (e: 'update:amountReceived', val: number): void
  (e: 'deposit-preset', preset: '25' | '50' | '50000' | '100000'): void
  (e: 'save', action: 'draft' | 'pay'): void
}>()
</script>

<template>
  <div class="space-y-3 pt-2 border-t border-border">
    <div class="flex items-center gap-2">
      <div class="inline-flex rounded border border-border overflow-hidden text-xs">
        <button
          type="button"
          @click="emit('update:discountType', 'amount')"
          class="px-2 py-1"
          :class="discountType === 'amount' ? 'bg-primary text-primary-foreground' : 'bg-background'"
        >
          Rp
        </button>
        <button
          type="button"
          @click="emit('update:discountType', 'percent')"
          class="px-2 py-1"
          :class="discountType === 'percent' ? 'bg-primary text-primary-foreground' : 'bg-background'"
        >
          %
        </button>
      </div>
      <Input
        :model-value="discountValue"
        type="number"
        min="0"
        step="1"
        placeholder="Discount"
        class="h-7 text-xs"
        @update:model-value="(v) => emit('update:discountValue', Number(v) || 0)"
      />
    </div>

    <div class="space-y-1 text-xs">
      <div v-if="discountTotal > 0" class="flex justify-between text-muted-foreground">
        <span>Discount</span>
        <span>-{{ formatMoney(discountTotal) }}</span>
      </div>
      <div class="flex items-center justify-between text-sm font-bold">
        <span>{{ activeDraftPaidAmount > 0 ? 'Total Tagihan' : 'Total' }}</span>
        <span>{{ formatMoney(cartTotal) }}</span>
      </div>
      <div v-if="activeDraftPaidAmount > 0" class="flex justify-between text-muted-foreground">
        <span>DP Sebelumnya</span>
        <span>-{{ formatMoney(activeDraftPaidAmount) }}</span>
      </div>
      <div v-if="activeDraftPaidAmount > 0" class="flex justify-between text-base font-bold text-primary">
        <span>Sisa Tagihan</span>
        <span>{{ formatMoney(remainingDue) }}</span>
      </div>
      <div v-if="totalCommission > 0" class="flex justify-between text-emerald-600 dark:text-emerald-400 font-medium">
        <span>Total Komisi Staf (internal)</span>
        <span>{{ formatMoney(totalCommission) }}</span>
      </div>
      <p v-if="unassignedAutoCommissionCount > 0" class="text-[11px] text-amber-600 dark:text-amber-400">
        {{ unassignedAutoCommissionCount }} item komisi belum dipilih stafnya (opsional).
      </p>
      <p v-if="isOverpaid" class="text-[11px] text-destructive font-medium">
        Total tagihan lebih kecil dari DP yang sudah masuk. Sesuaikan item/diskon.
      </p>
    </div>

    <!-- Toggle Mode Bayar: Lunas vs DP / Deposit -->
    <div v-if="remainingDue > 1" class="grid grid-cols-2 gap-1.5">
      <button
        type="button"
        @click="emit('update:paymentMode', 'full')"
        class="h-8 rounded-md border text-xs font-medium transition-colors"
        :class="paymentMode === 'full' ? 'bg-primary text-primary-foreground border-primary' : 'border-border text-muted-foreground hover:text-foreground'"
      >
        {{ activeDraftPaidAmount > 0 ? 'Lunasi Sisa' : 'Bayar Lunas' }}
      </button>
      <button
        type="button"
        @click="emit('update:paymentMode', 'deposit')"
        class="h-8 rounded-md border text-xs font-medium inline-flex items-center justify-center gap-1 transition-colors"
        :class="paymentMode === 'deposit' ? 'bg-amber-600 text-white border-amber-600' : 'border-border text-muted-foreground hover:text-foreground'"
      >
        <Wallet class="h-3.5 w-3.5" />
        <span>{{ activeDraftPaidAmount > 0 ? 'Tambah DP' : 'Bayar DP' }}</span>
      </button>
    </div>

    <!-- Form Input DP / Deposit -->
    <div
      v-if="paymentMode === 'deposit' && remainingDue > 1"
      class="rounded-md border border-amber-500/40 bg-amber-500/5 p-2.5 space-y-2"
    >
      <div class="flex flex-wrap gap-1">
        <button type="button" class="px-2 py-0.5 rounded border border-border bg-background text-[10px] hover:bg-muted" @click="emit('deposit-preset', '25')">25%</button>
        <button type="button" class="px-2 py-0.5 rounded border border-border bg-background text-[10px] hover:bg-muted" @click="emit('deposit-preset', '50')">50%</button>
        <button v-if="remainingDue > 50000" type="button" class="px-2 py-0.5 rounded border border-border bg-background text-[10px] hover:bg-muted" @click="emit('deposit-preset', '50000')">50rb</button>
        <button v-if="remainingDue > 100000" type="button" class="px-2 py-0.5 rounded border border-border bg-background text-[10px] hover:bg-muted" @click="emit('deposit-preset', '100000')">100rb</button>
      </div>
      <div class="space-y-1">
        <label class="text-[11px] font-medium">Nominal DP (Rp)</label>
        <Input
          :model-value="depositAmount"
          type="number"
          min="1"
          step="1"
          placeholder="Contoh: 50000"
          class="h-8 text-xs bg-background"
          @update:model-value="(v) => emit('update:depositAmount', Number(v) || 0)"
        />
      </div>
      <Input
        :model-value="depositNotes"
        placeholder="Catatan reservasi (mis: Grooming / Pet Hotel 2 mlm)"
        class="h-7 text-[11px] bg-background"
        @update:model-value="(v) => emit('update:depositNotes', String(v ?? ''))"
      />
      <div class="flex justify-between text-[11px]">
        <span class="text-muted-foreground">Sisa setelah DP</span>
        <span
          class="font-semibold"
          :class="depositAmount >= remainingDue ? 'text-destructive' : 'text-amber-600 dark:text-amber-400'"
        >
          {{ formatMoney(projectedRemainingBalance) }}
        </span>
      </div>
      <p v-if="!hasCustomer" class="text-[10px] text-amber-600 dark:text-amber-400">
        Wajib pilih atau isi nama pelanggan untuk transaksi DP.
      </p>
    </div>

    <div v-if="effectivePaymentAmount > 0" class="grid grid-cols-2 gap-1.5">
      <button
        v-for="m in (['cash', 'qris', 'transfer', 'card'] as const)"
        :key="m"
        type="button"
        @click="emit('update:paymentMethod', m)"
        class="rounded-md border px-2 py-1.5 text-xs font-medium uppercase transition-colors"
        :class="paymentMethod === m ? 'bg-primary text-primary-foreground border-primary' : 'border-border hover:bg-muted'"
      >
        {{ m }}
      </button>
    </div>

    <div v-if="paymentMethod === 'cash' && effectivePaymentAmount > 0" class="space-y-1">
      <div class="flex gap-1.5">
        <Input
          :model-value="amountReceived"
          type="number"
          min="0"
          step="1"
          placeholder="Uang diterima (Rp)"
          class="h-8 text-xs flex-1"
          @update:model-value="(v) => emit('update:amountReceived', Number(v) || 0)"
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          class="h-8 px-2.5 text-[11px] shrink-0"
          @click="emit('update:amountReceived', effectivePaymentAmount)"
        >
          Uang Pas
        </Button>
      </div>
      <div class="flex justify-between text-xs">
        <span class="text-muted-foreground">Kembalian</span>
        <span class="font-semibold">{{ formatMoney(cashChange) }}</span>
      </div>
    </div>

    <div class="flex gap-2">
      <Button
        v-if="activeDraftStatus !== 'partial'"
        variant="outline"
        class="gap-1.5"
        :disabled="cartCount === 0 || saving"
        @click="emit('save', 'draft')"
      >
        <PauseCircle class="h-4 w-4" />
        <span>Hold</span>
      </Button>
      <Button
        class="flex-1"
        :class="paymentMode === 'deposit' ? 'bg-amber-600 hover:bg-amber-700 text-white' : ''"
        :disabled="cartCount === 0 || saving || isOverpaid"
        @click="emit('save', 'pay')"
      >
        {{ primaryActionLabel }}
      </Button>
    </div>
  </div>
</template>
