<script setup lang="ts">
import type { PosCartItem } from '@/types/pos'
import BarcodeScannerModal from '@/components/common/BarcodeScannerModal.vue'
import { Button } from '@/components/ui/button'
import {
  AlertCircle,
  CheckCircle2,
  Minus,
  Plus,
  ReceiptText,
  ScanBarcode,
  ShoppingBag,
  Trash2,
} from 'lucide-vue-next'

defineProps<{
  open: boolean
  scanStatusMsg: string | null
  scanStatusType: 'success' | 'error' | 'warning' | null
  cartCount: number
  totalCartQty: number
  cartTotal: number
  lastScannedItem: PosCartItem | null
  formatMoney: (val: number) => string
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'detected', code: string): void
  (e: 'resume'): void
  (e: 'adjustQty', direction: 1 | -1): void
  (e: 'checkout'): void
}>()
</script>

<template>
  <BarcodeScannerModal
    :open="open"
    :continuous="false"
    :fullscreen="true"
    :pause-on-scan="true"
    title="Scan Barcode Kasir (POS)"
    hint="Arahkan ke barcode - otomatis jeda agar qty tidak dobel."
    :status-message="scanStatusMsg"
    :status-type="scanStatusType"
    @close="emit('close')"
    @detected="(code) => emit('detected', code)"
    @resume="emit('resume')"
  >
    <template #live-footer>
      <button
        v-if="cartCount > 0"
        type="button"
        class="w-full rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground px-3.5 py-2.5 flex items-center justify-between gap-2 text-sm font-semibold shadow-sm transition-colors"
        @click="emit('checkout')"
      >
        <span class="flex items-center gap-2">
          <ShoppingBag class="h-4 w-4 shrink-0" />
          <span>{{ cartCount }} item ({{ totalCartQty }} qty)</span>
        </span>
        <span class="flex items-center gap-2">
          <span>{{ formatMoney(cartTotal) }}</span>
          <span class="rounded bg-primary-foreground/20 px-2 py-0.5 text-xs">Bayar</span>
        </span>
      </button>
    </template>

    <template #paused="{ resume }">
      <div class="space-y-3">
        <div
          v-if="lastScannedItem"
          class="rounded-xl border border-primary/30 bg-primary/5 p-3 space-y-2.5"
        >
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0 flex items-start gap-2">
              <CheckCircle2 class="h-4 w-4 text-primary shrink-0 mt-0.5" />
              <div class="min-w-0">
                <p class="text-sm font-semibold text-foreground leading-snug break-words">
                  {{ lastScannedItem.description }}
                </p>
                <p class="text-xs text-primary font-medium mt-0.5">
                  {{ formatMoney(lastScannedItem.unit_price) }} / {{ lastScannedItem.unit }}
                </p>
              </div>
            </div>
            <span class="text-sm font-bold text-foreground whitespace-nowrap shrink-0">
              {{ formatMoney(lastScannedItem.subtotal) }}
            </span>
          </div>

          <div class="flex items-center justify-between gap-3 pt-2 border-t border-border">
            <span class="text-xs text-muted-foreground">Jumlah di keranjang</span>
            <div class="flex items-center gap-2">
              <button
                type="button"
                class="h-9 w-9 rounded-lg bg-background hover:bg-muted border border-border flex items-center justify-center text-foreground"
                :aria-label="lastScannedItem.qty <= 1 ? 'Hapus item' : 'Kurangi jumlah'"
                @click="emit('adjustQty', -1)"
              >
                <Trash2 v-if="lastScannedItem.qty <= 1" class="h-4 w-4 text-destructive" />
                <Minus v-else class="h-4 w-4" />
              </button>
              <span class="min-w-[3.25rem] text-center text-sm font-bold text-foreground tabular-nums">
                {{ lastScannedItem.qty }} {{ lastScannedItem.unit }}
              </span>
              <button
                type="button"
                class="h-9 w-9 rounded-lg bg-primary hover:bg-primary/90 flex items-center justify-center text-primary-foreground"
                aria-label="Tambah jumlah"
                @click="emit('adjustQty', 1)"
              >
                <Plus class="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        <div
          v-else
          class="rounded-xl border px-3 py-2.5 text-xs flex items-start gap-2"
          :class="
            scanStatusType === 'error'
              ? 'border-destructive/40 bg-destructive/10 text-destructive'
              : scanStatusType === 'warning'
                ? 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                : 'border-border bg-muted text-foreground'
          "
        >
          <AlertCircle
            v-if="scanStatusType === 'error' || scanStatusType === 'warning'"
            class="h-4 w-4 shrink-0 mt-0.5"
          />
          <span class="break-words">
            {{ scanStatusType === 'error' || scanStatusType === 'warning' ? scanStatusMsg : 'Item dihapus dari keranjang.' }}
          </span>
        </div>

        <div
          v-if="cartCount > 0"
          class="flex items-center justify-between text-xs text-muted-foreground px-1"
        >
          <span>Total Bill ({{ cartCount }} item • {{ totalCartQty }} qty)</span>
          <span class="text-sm font-bold text-foreground">{{ formatMoney(cartTotal) }}</span>
        </div>

        <div class="grid gap-2" :class="cartCount > 0 ? 'grid-cols-2' : 'grid-cols-1'">
          <Button
            type="button"
            variant="outline"
            class="h-11 gap-1.5 border-primary/40 text-primary hover:bg-primary/10 hover:text-primary font-semibold"
            @click="resume"
          >
            <ScanBarcode class="h-4 w-4" />
            <span>Scan Lagi</span>
          </Button>

          <Button
            v-if="cartCount > 0"
            type="button"
            class="h-11 gap-1.5 font-semibold"
            @click="emit('checkout')"
          >
            <ReceiptText class="h-4 w-4" />
            <span>Bayar</span>
          </Button>
        </div>
      </div>
    </template>
  </BarcodeScannerModal>
</template>