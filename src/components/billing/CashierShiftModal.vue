<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { supabase } from '@/lib/supabase'
import { useActiveBranch } from '@/composables/useActiveBranch'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { X } from 'lucide-vue-next'

export interface CashierShift {
  id: string
  branch_id?: string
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

const { activeBranchId, activeBranch } = useActiveBranch()

const saving = ref(false)
const loadingSummary = ref(false)
const movementLoadError = ref('')
let summarySeq = 0

// Open form
const openedBy = ref('Kasir')
const openingCash = ref<number>(0)

// Close form & summary
const cashSales = ref(0)
const cashDepositTotal = ref(0)
const qrisSales = ref(0)
const otherNonCashSales = ref(0)
const depositTotal = ref(0)
const settlementTotal = ref(0)
const cashInTotal = ref(0)
const cashOutTotal = ref(0)
const txCount = ref(0)
const actualCash = ref<number>(0)
const notes = ref('')

const shiftBranchLabel = computed(() => {
  const shiftBranch = props.activeShift?.branch_id
  if (shiftBranch && shiftBranch !== activeBranchId.value) {
    return shiftBranch.toUpperCase()
  }
  return activeBranch.value.name
})

const isBranchMismatch = computed(() => {
  const shiftBranch = props.activeShift?.branch_id
  return Boolean(shiftBranch && shiftBranch !== activeBranchId.value)
})

const formatIDR = (val: number) =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(val || 0)

const nonCashSales = computed(() => qrisSales.value + otherNonCashSales.value)

const expectedCash = computed(() => {
  if (!props.activeShift) return 0
  return (
    Number(props.activeShift.opening_cash || 0) +
    cashSales.value +
    cashInTotal.value -
    cashOutTotal.value
  )
})

const cashDiff = computed(() => Number(actualCash.value || 0) - expectedCash.value)

const resetSummary = () => {
  cashSales.value = 0
  cashDepositTotal.value = 0
  qrisSales.value = 0
  otherNonCashSales.value = 0
  depositTotal.value = 0
  settlementTotal.value = 0
  cashInTotal.value = 0
  cashOutTotal.value = 0
  txCount.value = 0
  actualCash.value = 0
}

const loadShiftSummary = async () => {
  const shift = props.activeShift
  if (!shift) return
  const seq = ++summarySeq
  const branch = shift.branch_id || activeBranchId.value
  loadingSummary.value = true
  movementLoadError.value = ''
  resetSummary()
  try {
    const [payRes, movRes] = await Promise.all([
      supabase
        .from('invoice_payments')
        .select('amount, payment_method, payment_type, invoices!inner(status, branch_id)')
        .eq('branch_id', branch)
        .eq('invoices.branch_id', branch)
        .neq('invoices.status', 'void')
        .gte('created_at', shift.opened_at),
      supabase
        .from('cashier_cash_movements')
        .select('movement_type, amount')
        .eq('shift_id', shift.id)
        .eq('branch_id', branch),
    ])

    if (seq !== summarySeq) return
    if (payRes.error) throw payRes.error

    let cSales = 0
    let cDp = 0
    let qSales = 0
    let oSales = 0
    let dpAll = 0
    let setAll = 0
    for (const pay of payRes.data ?? []) {
      const amt = Number(pay.amount || 0)
      const method = String(pay.payment_method || '').toLowerCase()
      if (method === 'cash') {
        cSales += amt
        if (pay.payment_type === 'deposit') cDp += amt
      } else if (method === 'qris') {
        qSales += amt
      } else {
        oSales += amt
      }

      if (pay.payment_type === 'deposit') dpAll += amt
      else if (pay.payment_type === 'settlement') setAll += amt
    }

    let cIn = 0
    let cOut = 0
    if (movRes.error) {
      movementLoadError.value = movRes.error.message || 'Gagal memuat Kas Kasir'
      emit('error', `Kas Kasir tidak termuat: ${movementLoadError.value}`)
    } else {
      for (const mov of movRes.data ?? []) {
        const amt = Number(mov.amount || 0)
        if (mov.movement_type === 'cash_in') cIn += amt
        else if (mov.movement_type === 'cash_out') cOut += amt
      }
    }

    cashSales.value = cSales
    cashDepositTotal.value = cDp
    qrisSales.value = qSales
    otherNonCashSales.value = oSales
    depositTotal.value = dpAll
    settlementTotal.value = setAll
    cashInTotal.value = cIn
    cashOutTotal.value = cOut
    txCount.value = (payRes.data ?? []).length
    actualCash.value = Number(shift.opening_cash || 0) + cSales + cIn - cOut
  } catch (err: any) {
    if (seq !== summarySeq) return
    emit('error', err.message || 'Gagal memuat ringkasan shift')
  } finally {
    if (seq === summarySeq) loadingSummary.value = false
  }
}

watch(
  () => [props.open, props.activeShift?.id, props.activeShift?.branch_id, activeBranchId.value],
  () => {
    if (!props.open) {
      summarySeq++
      loadingSummary.value = false
      return
    }
    notes.value = ''
    movementLoadError.value = ''
    if (props.activeShift) {
      loadShiftSummary()
    } else {
      summarySeq++
      loadingSummary.value = false
      resetSummary()
      openedBy.value = 'Kasir'
      openingCash.value = 0
    }
  },
  { immediate: true }
)

const handleOpenShift = async () => {
  const branch = activeBranchId.value
  saving.value = true
  try {
    const { data, error } = await supabase
      .from('cashier_shifts')
      .insert({
        branch_id: branch,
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
  const shift = props.activeShift
  if (!shift) return
  const branch = shift.branch_id || activeBranchId.value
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
      .eq('id', shift.id)
      .eq('branch_id', branch)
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
    <Card class="w-full max-w-md bg-background border-border max-h-[90vh] overflow-y-auto">
      <CardHeader class="flex flex-row items-center justify-between pb-3 border-b border-border">
        <CardTitle class="text-base">
          {{ activeShift ? 'Tutup Shift Kasir' : 'Buka Shift Kasir' }}
          <span class="text-xs font-normal text-muted-foreground">— {{ shiftBranchLabel }}</span>
        </CardTitle>
        <button type="button" @click="emit('close')"><X class="h-4 w-4" /></button>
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
            <Input v-model.number="openingCash" type="number" step="1" min="0" required />
          </div>
          <div class="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" @click="emit('close')">Batal</Button>
            <Button type="submit" :disabled="saving">{{ saving ? 'Membuka...' : 'Mulai Shift' }}</Button>
          </div>
        </form>

        <!-- Form Tutup Shift -->
        <form v-else @submit.prevent="handleCloseShift" class="space-y-4">
          <div
            v-if="isBranchMismatch"
            class="rounded-md border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400 px-3 py-2 text-[11px]"
          >
            Shift ini tercatat pada outlet {{ shiftBranchLabel }}, berbeda dari outlet aktif ({{ activeBranch.name }}). Rekap dan penutupan tetap mengunci ke outlet shift.
          </div>

          <div v-if="loadingSummary" class="text-xs text-muted-foreground py-4 text-center">
            Menghitung rekap shift...
          </div>
          <template v-else>
            <div
              v-if="movementLoadError"
              class="rounded-md border border-destructive/40 bg-destructive/10 text-destructive px-3 py-2 text-[11px]"
            >
              Gagal memuat Kas Kasir ({{ movementLoadError }}). Periksa kembali sebelum menutup shift.
            </div>

            <div class="rounded-md bg-muted/60 p-3 space-y-1.5 text-xs">
              <div class="flex justify-between">
                <span class="text-muted-foreground">Outlet</span>
                <span class="font-medium">{{ shiftBranchLabel }}</span>
              </div>
              <div class="flex justify-between">
                <span class="text-muted-foreground">Kasir</span>
                <span class="font-medium">{{ activeShift.opened_by }}</span>
              </div>
              <div class="flex justify-between">
                <span class="text-muted-foreground">Mulai Shift</span>
                <span>{{ new Date(activeShift.opened_at).toLocaleString('id-ID') }}</span>
              </div>
              <div class="flex justify-between">
                <span class="text-muted-foreground">Pembayaran Masuk</span>
                <span class="font-medium">{{ txCount }} bayar</span>
              </div>
              <div v-if="depositTotal > 0" class="flex justify-between text-[11px] text-amber-600 dark:text-amber-400 pl-2">
                <span>Total DP Diterima</span>
                <span>{{ formatIDR(depositTotal) }}</span>
              </div>
              <div v-if="settlementTotal > 0" class="flex justify-between text-[11px] text-emerald-600 dark:text-emerald-400 pl-2">
                <span>Total Pelunasan DP</span>
                <span>{{ formatIDR(settlementTotal) }}</span>
              </div>
              <div class="border-t border-border pt-1.5 flex justify-between">
                <span class="text-muted-foreground">Modal Awal</span>
                <span>{{ formatIDR(activeShift.opening_cash) }}</span>
              </div>
              <div class="flex justify-between">
                <span class="text-muted-foreground">Penjualan Tunai (Cash)</span>
                <span>{{ formatIDR(cashSales) }}</span>
              </div>
              <div v-if="cashDepositTotal > 0" class="flex justify-between text-[11px] text-muted-foreground pl-2">
                <span>Termasuk DP Tunai</span>
                <span>{{ formatIDR(cashDepositTotal) }}</span>
              </div>
              <div class="flex justify-between">
                <span class="text-muted-foreground">Kas Masuk (Operasional)</span>
                <span class="text-emerald-600 dark:text-emerald-400">+{{ formatIDR(cashInTotal) }}</span>
              </div>
              <div class="flex justify-between">
                <span class="text-muted-foreground">Kas Keluar (Operasional)</span>
                <span class="text-destructive">-{{ formatIDR(cashOutTotal) }}</span>
              </div>
              <div class="flex justify-between">
                <span class="text-muted-foreground">Non-Tunai (Total)</span>
                <span>{{ formatIDR(nonCashSales) }}</span>
              </div>
              <div v-if="nonCashSales > 0" class="flex justify-between text-[11px] text-muted-foreground pl-2">
                <span>QRIS: {{ formatIDR(qrisSales) }}</span>
                <span>Transfer/Card: {{ formatIDR(otherNonCashSales) }}</span>
              </div>
              <div class="border-t border-border pt-1.5 flex justify-between text-sm font-bold">
                <span>Uang Tunai Seharusnya</span>
                <span class="text-primary">{{ formatIDR(expectedCash) }}</span>
              </div>
            </div>

            <div class="space-y-1">
              <label class="text-xs font-medium">Uang Fisik di Laci (Rp)</label>
              <Input v-model.number="actualCash" type="number" step="1" min="0" required />
              <p
                class="text-[11px] font-medium"
                :class="cashDiff === 0 ? 'text-primary' : cashDiff < 0 ? 'text-destructive' : 'text-amber-600 dark:text-amber-400'"
              >
                Selisih: {{ cashDiff === 0 ? 'PAS (Rp 0)' : (cashDiff > 0 ? `+${formatIDR(cashDiff)}` : formatIDR(cashDiff)) }}
              </p>
            </div>

            <div class="space-y-1">
              <label class="text-xs font-medium">Catatan Penutupan (opsional)</label>
              <Input v-model="notes" placeholder="Contoh: Setor tunai Rp 500.000 ke owner" />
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