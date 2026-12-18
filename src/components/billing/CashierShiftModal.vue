<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { supabase } from '@/lib/supabase'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { X } from 'lucide-vue-next'

export interface CashierShift {
  id: string
  opened_by: string
  opening_cash: number
  expected_cash: number | null
  actual_cash: number | null
  cash_difference: number | null
  status: 'open' | 'closed'
  opened_at: string
  closed_at: string | null
  notes: string | null
}

const props = defineProps<{
  open: boolean
  activeShift: CashierShift | null
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'updated', shift: CashierShift | null): void
  (e: 'error', msg: string): void
}>()

const saving = ref(false)
const loadingSummary = ref(false)

// Open form
const openedBy = ref('Kasir')
const openingCash = ref<number>(0)

// Close form & summary
const cashSales = ref(0)
const nonCashSales = ref(0)
const txCount = ref(0)
const actualCash = ref<number>(0)
const notes = ref('')

const formatIDR = (val: number) =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(val || 0)

const expectedCash = computed(() => {
  if (!props.activeShift) return 0
  return Number(props.activeShift.opening_cash || 0) + cashSales.value
})

const cashDiff = computed(() => Number(actualCash.value || 0) - expectedCash.value)

const loadShiftSummary = async () => {
  if (!props.activeShift) return
  loadingSummary.value = true
  try {
    const { data, error } = await supabase
      .from('invoices')
      .select('total_amount, payment_method')
      .eq('status', 'paid')
      .gte('paid_at', props.activeShift.opened_at)
    if (error) throw error

    let cSales = 0
    let ncSales = 0
    for (const inv of data ?? []) {
      const amt = Number(inv.total_amount || 0)
      if (inv.payment_method === 'cash') cSales += amt
      else ncSales += amt
    }
    cashSales.value = cSales
    nonCashSales.value = ncSales
    txCount.value = (data ?? []).length
    actualCash.value = Number(props.activeShift.opening_cash || 0) + cSales
  } catch (err: any) {
    emit('error', err.message || 'Gagal memuat ringkasan shift')
  } finally {
    loadingSummary.value = false
  }
}

watch(
  () => [props.open, props.activeShift?.id],
  () => {
    if (!props.open) return
    notes.value = ''
    if (props.activeShift) {
      loadShiftSummary()
    } else {
      openedBy.value = 'Kasir'
      openingCash.value = 0
    }
  },
  { immediate: true }
)

const handleOpenShift = async () => {
  saving.value = true
  try {
    const { data, error } = await supabase
      .from('cashier_shifts')
      .insert({
        opened_by: openedBy.value.trim() || 'Kasir',
        opening_cash: Math.max(0, Number(openingCash.value || 0)),
        status: 'open',
      })
      .select()
      .single()
    if (error) throw error
    emit('updated', data as CashierShift)
    emit('close')
  } catch (err: any) {
    emit('error', err.message || 'Gagal membuka shift')
  } finally {
    saving.value = false
  }
}

const handleCloseShift = async () => {
  if (!props.activeShift) return
  saving.value = true
  try {
    const { error } = await supabase
      .from('cashier_shifts')
      .update({
        expected_cash: expectedCash.value,
        actual_cash: Number(actualCash.value || 0),
        cash_difference: cashDiff.value,
        status: 'closed',
        closed_at: new Date().toISOString(),
        notes: notes.value.trim() || null,
      })
      .eq('id', props.activeShift.id)
    if (error) throw error
    emit('updated', null)
    emit('close')
  } catch (err: any) {
    emit('error', err.message || 'Gagal menutup shift')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div v-if="open" class="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
    <Card class="w-full max-w-md bg-background border-border">
      <CardHeader class="flex flex-row items-center justify-between pb-3 border-b border-border">
        <CardTitle class="text-base">
          {{ activeShift ? 'Tutup Shift Kasir' : 'Buka Shift Kasir' }}
        </CardTitle>
        <button @click="emit('close')"><X class="h-4 w-4" /></button>
      </CardHeader>

      <CardContent class="pt-4">
        <!-- Form Buka Shift -->
        <form v-if="!activeShift" @submit.prevent="handleOpenShift" class="space-y-4">
          <div class="space-y-1">
            <label class="text-xs font-medium">Nama Kasir</label>
            <Input v-model="openedBy" required placeholder="Contoh: Rina" />
          </div>
          <div class="space-y-1">
            <label class="text-xs font-medium">Modal Awal Uang di Laci (Rp)</label>
            <Input v-model.number="openingCash" type="number" step="1000" min="0" required />
          </div>
          <div class="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" @click="emit('close')">Batal</Button>
            <Button type="submit" :disabled="saving">{{ saving ? 'Membuka...' : 'Mulai Shift' }}</Button>
          </div>
        </form>

        <!-- Form Tutup Shift -->
        <form v-else @submit.prevent="handleCloseShift" class="space-y-4">
          <div v-if="loadingSummary" class="text-xs text-muted-foreground py-4 text-center">
            Menghitung rekap shift...
          </div>
          <template v-else>
            <div class="rounded-md bg-muted/60 p-3 space-y-1.5 text-xs">
              <div class="flex justify-between">
                <span class="text-muted-foreground">Kasir</span>
                <span class="font-medium">{{ activeShift.opened_by }}</span>
              </div>
              <div class="flex justify-between">
                <span class="text-muted-foreground">Mulai Shift</span>
                <span>{{ new Date(activeShift.opened_at).toLocaleString('id-ID') }}</span>
              </div>
              <div class="flex justify-between">
                <span class="text-muted-foreground">Jumlah Transaksi Lunas</span>
                <span class="font-medium">{{ txCount }} nota</span>
              </div>
              <div class="border-t border-border pt-1.5 flex justify-between">
                <span class="text-muted-foreground">Modal Awal</span>
                <span>{{ formatIDR(activeShift.opening_cash) }}</span>
              </div>
              <div class="flex justify-between">
                <span class="text-muted-foreground">Penjualan Tunai (Cash)</span>
                <span>{{ formatIDR(cashSales) }}</span>
              </div>
              <div class="flex justify-between">
                <span class="text-muted-foreground">Non-Tunai (QRIS / Transfer / Card)</span>
                <span>{{ formatIDR(nonCashSales) }}</span>
              </div>
              <div class="border-t border-border pt-1.5 flex justify-between text-sm font-bold">
                <span>Uang Tunai Seharusnya</span>
                <span class="text-primary">{{ formatIDR(expectedCash) }}</span>
              </div>
            </div>

            <div class="space-y-1">
              <label class="text-xs font-medium">Uang Fisik di Laci (Rp)</label>
              <Input v-model.number="actualCash" type="number" step="1000" min="0" required />
              <p class="text-[11px] font-medium" :class="cashDiff === 0 ? 'text-primary' : cashDiff < 0 ? 'text-destructive' : 'text-amber-600 dark:text-amber-400'">
                Selisih: {{ cashDiff === 0 ? 'PAS (Rp 0)' : (cashDiff > 0 ? `+${formatIDR(cashDiff)}` : formatIDR(cashDiff)) }}
              </p>
            </div>

            <div class="space-y-1">
              <label class="text-xs font-medium">Catatan Penutupan (opsional)</label>
              <Input v-model="notes" placeholder="Contoh: Kurang Rp 2.000 untuk beli galon" />
            </div>

            <div class="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" @click="emit('close')">Batal</Button>
              <Button type="submit" :disabled="saving">{{ saving ? 'Menyimpan...' : 'Tutup Shift' }}</Button>
            </div>
          </template>
        </form>
      </CardContent>
    </Card>
  </div>
</template>
