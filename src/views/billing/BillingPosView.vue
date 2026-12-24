<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import type { CatalogTab, OwnerRow, QuickOwnerPayload } from '@/types/pos'
import { usePosBilling } from '@/composables/usePosBilling'
import PosCatalogPanel from '@/components/pos/PosCatalogPanel.vue'
import PosCartPanel from '@/components/pos/PosCartPanel.vue'
import PosCheckoutSummary from '@/components/pos/PosCheckoutSummary.vue'
import PosCustomerModals from '@/components/pos/PosCustomerModals.vue'
import ReceiptModal from '@/components/billing/ReceiptModal.vue'
import CashierShiftModal from '@/components/billing/CashierShiftModal.vue'
import PosAttendanceModal from '@/components/billing/PosAttendanceModal.vue'
import BarcodeScannerModal from '@/components/common/BarcodeScannerModal.vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { X, ReceiptText, Clock, Users, UserPlus, PawPrint, Minus, Plus, CheckCircle2, AlertCircle, ScanBarcode, ShoppingBag, Trash2, UserCheck } from 'lucide-vue-next'

const catalogTab = ref<CatalogTab>('retail')
const searchQuery = ref('')
const showShiftModal = ref(false)
const showAttendanceModal = ref(false)
const attendanceSummary = ref({
  selfCheckedIn: false,
  selfCheckedOut: false,
  presentCount: 0,
  totalCount: 0,
})
const onAttendanceUpdated = (s: {
  selfCheckedIn: boolean
  selfCheckedOut: boolean
  presentCount: number
  totalCount: number
}) => {
  attendanceSummary.value = s
}
const showMobileBill = ref(false)
const showScannerModal = ref(false)
const showCustomerModal = ref(false)
const showQuickOwnerModal = ref(false)
const quickAddPrefill = ref('')

const {
  activeBranchId,
  activeBranch,
  loading,
  saving,
  savingOwner,
  errorMsg,
  successMsg,
  scanStatusMsg,
  scanStatusType,
  retailProducts,
  clinicMedicines,
  services,
  unpaidInvoices,
  owners,
  pets,
  activeShift,
  activeDraftId,
  activeDraftStatus,
  activeDraftPaidAmount,
  selectedOwnerId,
  selectedOwner,
  customerName,
  customerPhone,
  cart,
  activeStaff,
  totalCommission,
  unassignedAutoCommissionCount,
  discountType,
  discountValue,
  discountTotal,
  cartTotal,
  isOverpaid,
  remainingDue,
  paymentMode,
  depositAmount,
  depositNotes,
  effectivePaymentAmount,
  projectedRemainingBalance,
  paymentMethod,
  amountReceived,
  cashChange,
  primaryActionLabel,
  completedInvoice,
  formatIDR,
  getOwnerPets,
  addToCart,
  removeCartItem,
  updateQty,
  recalcCommission,
  setItemStaff,
  setItemCommissionRate,
  setItemCommissionAmount,
  enableItemCommission,
  disableItemCommission,
  handleBarcodeDetected,
  handlePosSearchEnter,
  selectOwner,
  clearSelectedOwner,
  saveQuickOwner,
  resetCart,
  loadDraftInvoice,
  setDepositPreset,
  saveInvoice,
} = usePosBilling()

watch(activeBranchId, () => {
  showScannerModal.value = false
  lastScannedKey.value = null
  showCustomerModal.value = false
  showQuickOwnerModal.value = false
  showShiftModal.value = false
  showAttendanceModal.value = false
  searchQuery.value = ''
})

const onSearchEnter = () => {
  if (handlePosSearchEnter(searchQuery.value)) {
    searchQuery.value = ''
  }
}

const openQuickAdd = (prefill = '') => {
  quickAddPrefill.value = prefill
  showCustomerModal.value = false
  showQuickOwnerModal.value = true
}

const handleSelectOwner = (owner: OwnerRow) => {
  selectOwner(owner)
  showCustomerModal.value = false
  showQuickOwnerModal.value = false
}

const handleSaveQuickOwner = async (payload: QuickOwnerPayload) => {
  const ok = await saveQuickOwner(payload)
  if (ok) showQuickOwnerModal.value = false
}
const lastScannedKey = ref<{ item_type: string; reference_id: string; step: number } | null>(null)

const lastScannedIndex = computed(() => {
  const target = lastScannedKey.value
  if (!target) return -1
  return cart.value.findIndex(
    (c) => c.item_type === target.item_type && c.reference_id === target.reference_id
  )
})

const lastScannedItem = computed(() => {
  const idx = lastScannedIndex.value
  return idx >= 0 ? cart.value[idx] : null
})

const totalCartQty = computed(() =>
  Number(cart.value.reduce((sum, c) => sum + c.qty, 0).toFixed(2))
)

const adjustLastScannedQty = (direction: 1 | -1) => {
  const idx = lastScannedIndex.value
  const item = lastScannedItem.value
  const target = lastScannedKey.value
  if (idx < 0 || !item || !target) return
  const nextQty = Number((item.qty + direction * target.step).toFixed(2))
  updateQty(idx, nextQty)
}

const onPosBarcodeDetected = (code: string) => {
  const prevQtyByKey = new Map<string, number>()
  for (const item of cart.value) {
    prevQtyByKey.set(`${item.item_type}:${item.reference_id}`, item.qty)
  }

  handleBarcodeDetected(code)

  if (scanStatusType.value === 'success') {
    // Redam toast global agar tidak menumpuk di atas scanner / header Current Bill
    successMsg.value = null
    errorMsg.value = null
    const changed = cart.value.find((item) => {
      const prev = prevQtyByKey.get(`${item.item_type}:${item.reference_id}`)
      return prev === undefined || item.qty !== prev
    })
    if (changed) {
      lastScannedKey.value = {
        item_type: changed.item_type,
        reference_id: changed.reference_id,
        step: 1,
      }
    } else {
      lastScannedKey.value = null
    }
  } else {
    // Pesan error ditampilkan langsung di panel scanner yang sedang dijeda
    errorMsg.value = null
    lastScannedKey.value = null
  }
}

const onScannerResume = () => {
  lastScannedKey.value = null
  scanStatusMsg.value = null
  scanStatusType.value = null
}

const closeScanner = () => {
  showScannerModal.value = false
  lastScannedKey.value = null
  scanStatusMsg.value = null
  scanStatusType.value = null
}

const goToCheckoutFromScanner = () => {
  showScannerModal.value = false
  lastScannedKey.value = null
  scanStatusMsg.value = null
  scanStatusType.value = null
  successMsg.value = null
  showMobileBill.value = true
}
</script>

<template>
  <div class="space-y-6">
    <!-- Toast Notifications -->
    <div
      v-if="errorMsg"
      class="print:hidden fixed top-2 inset-x-3 sm:inset-x-auto sm:top-4 sm:right-4 z-[80] sm:max-w-sm rounded-lg border border-destructive/40 bg-destructive text-destructive-foreground px-3 py-2 sm:px-4 sm:py-3 text-xs sm:text-sm shadow-lg flex items-start gap-2.5"
    >
      <span class="flex-1 break-words">{{ errorMsg }}</span>
      <button type="button" @click="errorMsg = null" class="font-bold opacity-80 hover:opacity-100"><X class="h-4 w-4" /></button>
    </div>
    <div
      v-if="successMsg"
      class="print:hidden fixed top-2 inset-x-3 sm:inset-x-auto sm:top-4 sm:right-4 z-[80] sm:max-w-sm rounded-lg border border-border bg-primary text-primary-foreground px-3 py-2 sm:px-4 sm:py-3 text-xs sm:text-sm shadow-lg flex items-start gap-2.5"
    >
      <span class="flex-1 break-words">{{ successMsg }}</span>
      <button type="button" @click="successMsg = null" class="font-bold opacity-80 hover:opacity-100"><X class="h-4 w-4" /></button>
    </div>

    <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 print:hidden">
      <div>
        <h1 class="text-2xl font-semibold tracking-tight flex flex-wrap items-baseline gap-2">
          <span>POS / Kasir</span>
          <span class="text-xs font-normal text-muted-foreground">&mdash; {{ activeBranch.name }}</span>
        </h1>
        <p class="text-sm text-muted-foreground">Kasir retail, jasa, DP/pelunasan, absen staf &amp; struk 58mm/WA.</p>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          class="gap-1.5 w-fit"
          :class="attendanceSummary.selfCheckedIn && !attendanceSummary.selfCheckedOut ? 'border-emerald-500/50 text-emerald-700 dark:text-emerald-400' : ''"
          @click="showAttendanceModal = true"
        >
          <UserCheck class="h-4 w-4" />
          <span>Absen{{ attendanceSummary.totalCount > 0 ? ` (${attendanceSummary.presentCount}/${attendanceSummary.totalCount})` : '' }}</span>
        </Button>
        <Button :variant="activeShift ? 'outline' : 'default'" size="sm" class="gap-1.5 w-fit" @click="showShiftModal = true">
          <Clock class="h-4 w-4" />
          <span>{{ activeShift ? 'Shift: ' + activeShift.opened_by + ' (Tutup)' : 'Buka Shift Kasir' }}</span>
        </Button>
      </div>
    </div>

    <Card v-if="unpaidInvoices.length > 0" class="print:hidden">
      <CardHeader class="pb-3">
        <CardTitle class="text-sm font-medium">Pending Draft / DP Belum Lunas ({{ unpaidInvoices.length }})</CardTitle>
      </CardHeader>
      <CardContent class="flex flex-wrap gap-2">
        <button
          v-for="inv in unpaidInvoices"
          :key="inv.id"
          type="button"
          @click="loadDraftInvoice(inv)"
          class="rounded-md border px-3 py-2 text-xs flex items-center gap-2 transition-colors"
          :class="activeDraftId === inv.id ? 'border-primary bg-muted font-medium' : 'border-border hover:bg-muted/50'"
        >
          <Badge
            v-if="inv.status === 'partial'"
            variant="outline"
            class="text-[9px] px-1 py-0 border-amber-500/50 bg-amber-500/10 text-amber-600 dark:text-amber-400"
          >
            DP
          </Badge>
          <span>{{ inv.customer_name || 'Clinic Client' }}</span>
          <span class="text-muted-foreground">
            {{ inv.status === 'partial' ? 'Sisa ' + formatIDR(inv.balance_due ?? Math.max(0, inv.total_amount - (inv.paid_amount ?? 0))) : formatIDR(inv.total_amount) }}
          </span>
        </button>
      </CardContent>
    </Card>

    <div class="grid gap-6 lg:grid-cols-3 print:hidden">
      <PosCatalogPanel
        v-model:catalog-tab="catalogTab"
        v-model:search-query="searchQuery"
        :loading="loading"
        :retail-products="retailProducts"
        :clinic-medicines="clinicMedicines"
        :services="services"
        :format-money="formatIDR"
        @search-enter="onSearchEnter"
        @open-scanner="scanStatusMsg = null; scanStatusType = null; lastScannedKey = null; showScannerModal = true"
        @add-item="addToCart"
      />

      <div
        v-if="showMobileBill"
        class="lg:hidden fixed inset-0 z-50 bg-black/50"
        @click="showMobileBill = false"
      />
      <Card
        :class="showMobileBill
          ? 'fixed inset-x-0 bottom-0 z-50 max-h-[82dvh] overflow-y-auto rounded-t-2xl shadow-2xl lg:static lg:max-h-none lg:overflow-visible lg:rounded-lg lg:shadow-none lg:h-fit lg:sticky lg:top-6'
          : 'hidden lg:block h-fit sticky top-6'"
      >
        <CardHeader class="pb-3 border-b border-border flex flex-row items-center justify-between">
          <CardTitle class="text-base flex items-center gap-2">
            <ReceiptText class="h-4 w-4" />
            <span>
              {{ activeDraftStatus === 'partial' ? 'Pelunasan DP' : activeDraftId ? 'Draft Invoice' : 'Current Bill' }}
            </span>
          </CardTitle>
          <div class="flex items-center gap-2">
            <button v-if="activeDraftId || cart.length > 0" type="button" @click="resetCart" class="text-xs text-muted-foreground hover:text-foreground">Clear</button>
            <button type="button" @click="showMobileBill = false" class="lg:hidden p-1 rounded-md text-muted-foreground hover:text-foreground" aria-label="Tutup bill">
              <X class="h-4 w-4" />
            </button>
          </div>
        </CardHeader>

        <CardContent class="p-4 space-y-4">
          <div
            v-if="activeDraftStatus === 'partial' && activeDraftPaidAmount > 0"
            class="rounded-md border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs space-y-1"
          >
            <div class="flex items-center justify-between font-medium text-amber-700 dark:text-amber-300">
              <span>DP Sudah Masuk</span>
              <span>{{ formatIDR(activeDraftPaidAmount) }}</span>
            </div>
            <div class="flex items-center justify-between font-bold">
              <span>Sisa Pelunasan</span>
              <span>{{ formatIDR(remainingDue) }}</span>
            </div>
            <p class="text-[10px] text-muted-foreground">Item tambahan bisa langsung dimasukkan ke keranjang sebelum pelunasan.</p>
          </div>

          <div class="space-y-2">
            <div class="flex items-center justify-between gap-2">
              <label class="text-xs font-medium">Pelanggan</label>
              <div class="flex items-center gap-1">
                <Button type="button" variant="outline" size="sm" class="h-6 px-2 text-[11px] gap-1" @click="showCustomerModal = true">
                  <Users class="h-3 w-3" />
                  <span>{{ selectedOwner ? 'Ganti' : 'Pilih' }}</span>
                </Button>
                <Button type="button" variant="default" size="sm" class="h-6 px-2 text-[11px] gap-1" @click="openQuickAdd('')">
                  <UserPlus class="h-3 w-3" />
                  <span>Baru</span>
                </Button>
              </div>
            </div>

            <div v-if="selectedOwner" class="rounded-md border border-primary/40 bg-primary/5 p-2.5 space-y-2">
              <div class="flex items-start justify-between gap-2">
                <div class="min-w-0 space-y-1">
                  <div class="flex flex-wrap items-center gap-1.5">
                    <p class="text-sm font-semibold leading-tight truncate">{{ selectedOwner.name }}</p>
                    <Badge v-if="selectedOwner.customer_group" variant="secondary" class="text-[10px] px-1.5 py-0">
                      {{ selectedOwner.customer_group }}
                    </Badge>
                    <span v-else class="text-[10px] text-muted-foreground">Tanpa Grup</span>
                  </div>
                  <p v-if="getOwnerPets(selectedOwner.id).length > 0" class="text-[11px] text-muted-foreground flex items-center gap-1">
                    <PawPrint class="h-3 w-3 shrink-0" />
                    <span class="truncate">{{ getOwnerPets(selectedOwner.id).map((p) => p.name).join(', ') }}</span>
                  </p>
                </div>
                <button
                  v-if="activeDraftPaidAmount === 0"
                  type="button"
                  @click="clearSelectedOwner"
                  class="text-muted-foreground hover:text-foreground p-0.5 shrink-0"
                  title="Lepas pelanggan (kembali ke Walk-in)"
                >
                  <X class="h-3.5 w-3.5" />
                </button>
              </div>
              <Input v-model="customerPhone" placeholder="No. WA untuk struk (0812...)" class="h-7 text-xs bg-background" />
            </div>

            <div v-else class="grid grid-cols-2 gap-2">
              <Input v-model="customerName" placeholder="Walk-in Customer" class="h-8 text-xs" />
              <Input v-model="customerPhone" placeholder="WA: 0812..." class="h-8 text-xs" />
            </div>
          </div>

          <PosCartPanel
            :cart="cart"
            :employees="activeStaff"
            :format-money="formatIDR"
            @remove="removeCartItem"
            @update-qty="updateQty"
            @staff-change="setItemStaff"
            @rate-input="setItemCommissionRate"
            @amount-input="setItemCommissionAmount"
            @commission-blur="recalcCommission"
            @enable-commission="enableItemCommission"
            @disable-commission="disableItemCommission"
          />

          <PosCheckoutSummary
            v-model:discount-type="discountType"
            v-model:discount-value="discountValue"
            v-model:payment-mode="paymentMode"
            v-model:deposit-amount="depositAmount"
            v-model:deposit-notes="depositNotes"
            v-model:payment-method="paymentMethod"
            v-model:amount-received="amountReceived"
            :cart-count="cart.length"
            :saving="saving"
            :active-draft-status="activeDraftStatus"
            :active-draft-paid-amount="activeDraftPaidAmount"
            :discount-total="discountTotal"
            :cart-total="cartTotal"
            :remaining-due="remainingDue"
            :total-commission="totalCommission"
            :unassigned-auto-commission-count="unassignedAutoCommissionCount"
            :is-overpaid="isOverpaid"
            :effective-payment-amount="effectivePaymentAmount"
            :projected-remaining-balance="projectedRemainingBalance"
            :has-customer="Boolean(selectedOwnerId || customerName.trim())"
            :cash-change="cashChange"
            :primary-action-label="primaryActionLabel"
            :format-money="formatIDR"
            @deposit-preset="setDepositPreset"
            @save="saveInvoice"
          />
        </CardContent>
      </Card>
    </div>

    <div
      v-if="cart.length > 0 && !showMobileBill"
      class="lg:hidden print:hidden fixed bottom-[4.5rem] inset-x-3 z-40"
    >
      <button
        type="button"
        @click="showMobileBill = true"
        class="w-full rounded-xl bg-primary text-primary-foreground shadow-lg px-4 py-3 flex items-center justify-between gap-3"
      >
        <div class="flex items-center gap-2 text-left">
          <ReceiptText class="h-4 w-4 shrink-0" />
          <span class="text-sm font-semibold">{{ cart.length }} item di Bill</span>
        </div>
        <div class="flex items-center gap-2">
          <span class="text-sm font-bold">{{ formatIDR(cartTotal) }}</span>
          <span class="text-xs bg-primary-foreground/20 px-2 py-0.5 rounded-md">Lihat</span>
        </div>
      </button>
    </div>

    <PosCustomerModals
      :show-picker="showCustomerModal"
      :show-quick-add="showQuickOwnerModal"
      :quick-add-prefill="quickAddPrefill"
      :owners="owners"
      :pets="pets"
      :selected-owner-id="selectedOwnerId"
      :branch-name="activeBranch.name"
      :saving-owner="savingOwner"
      @close-picker="showCustomerModal = false"
      @close-quick-add="showQuickOwnerModal = false"
      @request-quick-add="openQuickAdd"
      @select-owner="handleSelectOwner"
      @save-owner="handleSaveQuickOwner"
    />

    <ReceiptModal :invoice="completedInvoice" @close="completedInvoice = null" />
    <CashierShiftModal
      :open="showShiftModal"
      :active-shift="activeShift"
      @close="showShiftModal = false"
      @updated="(s) => (activeShift = s)"
      @error="(m) => (errorMsg = m)"
    />
    <PosAttendanceModal
      :open="showAttendanceModal"
      @close="showAttendanceModal = false"
      @updated="onAttendanceUpdated"
      @error="(m) => (errorMsg = m)"
    />
    <BarcodeScannerModal
      :open="showScannerModal"
      :continuous="false"
      :fullscreen="true"
      :pause-on-scan="true"
      title="Scan Barcode Kasir (POS)"
      hint="Arahkan ke barcode - otomatis jeda agar qty tidak dobel."
      :status-message="scanStatusMsg"
      :status-type="scanStatusType"
      @close="closeScanner"
      @detected="onPosBarcodeDetected"
      @resume="onScannerResume"
    >
      <template #live-footer>
        <button
          v-if="cart.length > 0"
          type="button"
          @click="goToCheckoutFromScanner"
          class="w-full rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground px-3.5 py-2.5 flex items-center justify-between gap-2 text-sm font-semibold shadow-sm transition-colors"
        >
          <span class="flex items-center gap-2">
            <ShoppingBag class="h-4 w-4 shrink-0" />
            <span>{{ cart.length }} item ({{ totalCartQty }} qty)</span>
          </span>
          <span class="flex items-center gap-2">
            <span>{{ formatIDR(cartTotal) }}</span>
            <span class="rounded bg-primary-foreground/20 px-2 py-0.5 text-xs">Bayar</span>
          </span>
        </button>
      </template>

      <template #paused="{ resume }">
        <div class="space-y-3">
          <!-- Item berhasil masuk keranjang -->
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
                    {{ formatIDR(lastScannedItem.unit_price) }} / {{ lastScannedItem.unit }}
                  </p>
                </div>
              </div>
              <span class="text-sm font-bold text-foreground whitespace-nowrap shrink-0">
                {{ formatIDR(lastScannedItem.subtotal) }}
              </span>
            </div>

            <div class="flex items-center justify-between gap-3 pt-2 border-t border-border">
              <span class="text-xs text-muted-foreground">Jumlah di keranjang</span>
              <div class="flex items-center gap-2">
                <button
                  type="button"
                  @click="adjustLastScannedQty(-1)"
                  class="h-9 w-9 rounded-lg bg-background hover:bg-muted border border-border flex items-center justify-center text-foreground"
                  :aria-label="lastScannedItem.qty <= 1 ? 'Hapus item' : 'Kurangi jumlah'"
                >
                  <Trash2 v-if="lastScannedItem.qty <= 1" class="h-4 w-4 text-destructive" />
                  <Minus v-else class="h-4 w-4" />
                </button>
                <span class="min-w-[3.25rem] text-center text-sm font-bold text-foreground tabular-nums">
                  {{ lastScannedItem.qty }} {{ lastScannedItem.unit }}
                </span>
                <button
                  type="button"
                  @click="adjustLastScannedQty(1)"
                  class="h-9 w-9 rounded-lg bg-primary hover:bg-primary/90 flex items-center justify-center text-primary-foreground"
                  aria-label="Tambah jumlah"
                >
                  <Plus class="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>

          <!-- Barcode belum terdaftar / item baru saja dihapus -->
          <div
            v-else
            class="rounded-xl border px-3 py-2.5 text-xs flex items-start gap-2"
            :class="
              scanStatusType === 'error'
                ? 'border-destructive/40 bg-destructive/10 text-destructive'
                : 'border-border bg-muted text-foreground'
            "
          >
            <AlertCircle
              v-if="scanStatusType === 'error'"
              class="h-4 w-4 text-destructive shrink-0 mt-0.5"
            />
            <span class="break-words">
              {{ scanStatusType === 'error' ? scanStatusMsg : 'Item dihapus dari keranjang.' }}
            </span>
          </div>

          <!-- Ringkasan total keranjang -->
          <div
            v-if="cart.length > 0"
            class="flex items-center justify-between text-xs text-muted-foreground px-1"
          >
            <span>Total Bill ({{ cart.length }} item • {{ totalCartQty }} qty)</span>
            <span class="text-sm font-bold text-foreground">{{ formatIDR(cartTotal) }}</span>
          </div>

          <!-- Tombol aksi cepat -->
          <div class="grid gap-2" :class="cart.length > 0 ? 'grid-cols-2' : 'grid-cols-1'">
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
              v-if="cart.length > 0"
              type="button"
              class="h-11 gap-1.5 font-semibold"
              @click="goToCheckoutFromScanner"
            >
              <ReceiptText class="h-4 w-4" />
              <span>Bayar</span>
            </Button>
          </div>
        </div>
      </template>
    </BarcodeScannerModal>
  </div>
</template>
