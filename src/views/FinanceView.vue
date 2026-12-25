<script setup lang="ts">
import { computed } from 'vue'
import { useFinanceReport } from '@/composables/useFinanceReport'
import FinanceCashierTab from '@/components/finance/FinanceCashierTab.vue'
import FinanceCashDrawerTab from '@/components/finance/FinanceCashDrawerTab.vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ReceiptText, RefreshCw, Wallet, X } from 'lucide-vue-next'

const {
  activeBranch,
  activeTab,
  loading,
  savingMovement,
  deletingId,
  errorMsg,
  successMsg,
  dateFrom,
  dateTo,
  activePreset,
  payments,
  voidInvoices,
  shifts,
  movements,
  activeShift,
  activeShiftCashSales,
  activeShiftCashDeposit,
  activeShiftNonCashSales,
  activeShiftDepositTotal,
  activeShiftSettlementTotal,
  activeShiftTxCount,
  activeShiftCashIn,
  activeShiftCashOut,
  activeShiftExpectedCash,
  movementType,
  movementCategory,
  movementAmount,
  movementDescription,
  recordedBy,
  text,
  categoryOptions,
  categoryLabel,
  paymentTypeLabel,
  formatDateTime,
  totalRevenue,
  uniqueInvoiceCount,
  depositTotal,
  cashSalesTotal,
  cashDepositTotal,
  qrisSalesTotal,
  transferSalesTotal,
  cardSalesTotal,
  nonCashSalesTotal,
  voidTotal,
  cashInTotal,
  cashOutTotal,
  netCashMovement,
  showShiftBadgeLabel,
  refreshAll,
  applyPreset,
  onDateChange,
  handleAddMovement,
  handleDeleteMovement,
  openCashDrawerForm,
} = useFinanceReport()

const cashierSummary = computed(() => ({
  totalRevenue: totalRevenue.value,
  uniqueInvoiceCount: uniqueInvoiceCount.value,
  depositTotal: depositTotal.value,
  cashSalesTotal: cashSalesTotal.value,
  cashDepositTotal: cashDepositTotal.value,
  qrisSalesTotal: qrisSalesTotal.value,
  transferSalesTotal: transferSalesTotal.value,
  cardSalesTotal: cardSalesTotal.value,
  nonCashSalesTotal: nonCashSalesTotal.value,
  voidTotal: voidTotal.value,
  cashInTotal: cashInTotal.value,
  cashOutTotal: cashOutTotal.value,
  netCashMovement: netCashMovement.value,
}))

const liveShiftSummary = computed(() => ({
  cashSales: activeShiftCashSales.value,
  cashDeposit: activeShiftCashDeposit.value,
  nonCashSales: activeShiftNonCashSales.value,
  depositTotal: activeShiftDepositTotal.value,
  settlementTotal: activeShiftSettlementTotal.value,
  txCount: activeShiftTxCount.value,
  cashIn: activeShiftCashIn.value,
  cashOut: activeShiftCashOut.value,
  expectedCash: activeShiftExpectedCash.value,
}))
</script>

<template>
  <div class="space-y-4">
    <!-- Toast Notifications -->
    <div
      v-if="errorMsg"
      class="fixed top-4 right-4 z-50 max-w-sm rounded-lg border border-destructive/40 bg-destructive text-destructive-foreground px-4 py-3 text-sm shadow-lg flex items-start gap-3"
    >
      <span class="flex-1 break-words">{{ errorMsg }}</span>
      <button type="button" class="opacity-80 hover:opacity-100" @click="errorMsg = ''">
        <X class="h-4 w-4" />
      </button>
    </div>
    <div
      v-if="successMsg"
      class="fixed top-4 right-4 z-50 max-w-sm rounded-lg border border-border bg-primary text-primary-foreground px-4 py-3 text-sm shadow-lg flex items-start gap-3"
    >
      <span class="flex-1 break-words">{{ successMsg }}</span>
      <button type="button" class="opacity-80 hover:opacity-100" @click="successMsg = ''">
        <X class="h-4 w-4" />
      </button>
    </div>

    <!-- Header -->
    <div>
      <h1 class="text-2xl font-semibold tracking-tight">{{ text.title }}</h1>
      <p class="text-sm text-muted-foreground">
        {{ text.subtitle }} &mdash; Outlet: <strong class="text-foreground">{{ activeBranch.name }}</strong>
      </p>
    </div>

    <!-- Tabs & Date Controls Toolbar -->
    <div class="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
      <div class="inline-flex rounded-md border border-border p-1 bg-muted/40 w-fit shrink-0">
        <button
          type="button"
          class="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-sm transition-colors whitespace-nowrap"
          :class="activeTab === 'kasir' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'"
          @click="activeTab = 'kasir'"
        >
          <ReceiptText class="h-4 w-4" />
          <span>{{ text.tabCashier }}</span>
        </button>
        <button
          type="button"
          class="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-sm transition-colors whitespace-nowrap"
          :class="activeTab === 'cash_drawer' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'"
          @click="activeTab = 'cash_drawer'"
        >
          <Wallet class="h-4 w-4" />
          <span>{{ text.tabDrawer }}</span>
        </button>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <div class="inline-flex rounded-md border border-border p-0.5 bg-muted/40 shrink-0">
          <button
            type="button"
            class="px-2.5 py-1 text-xs font-medium rounded-sm transition-colors whitespace-nowrap"
            :class="activePreset === 'today' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'"
            @click="applyPreset('today')"
          >
            {{ text.today }}
          </button>
          <button
            type="button"
            class="px-2.5 py-1 text-xs font-medium rounded-sm transition-colors whitespace-nowrap"
            :class="activePreset === '7d' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'"
            @click="applyPreset('7d')"
          >
            {{ text.days7 }}
          </button>
          <button
            type="button"
            class="px-2.5 py-1 text-xs font-medium rounded-sm transition-colors whitespace-nowrap"
            :class="activePreset === '30d' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'"
            @click="applyPreset('30d')"
          >
            {{ text.days30 }}
          </button>
        </div>
        <div class="flex items-center gap-1.5 shrink-0">
          <Input v-model="dateFrom" type="date" class="w-[132px] h-8 text-xs" @change="onDateChange" />
          <span class="text-xs text-muted-foreground">-</span>
          <Input v-model="dateTo" type="date" class="w-[132px] h-8 text-xs" @change="onDateChange" />
        </div>
        <Button variant="outline" size="sm" class="gap-1.5 h-8 shrink-0 whitespace-nowrap" :disabled="loading" @click="refreshAll()">
          <RefreshCw class="h-3.5 w-3.5" :class="loading ? 'animate-spin' : ''" />
          <span>{{ text.refresh }}</span>
        </Button>
      </div>
    </div>

    <FinanceCashierTab
      v-if="activeTab === 'kasir'"
      :text="text"
      :loading="loading"
      :payments="payments"
      :void-invoices="voidInvoices"
      :shifts="shifts"
      :active-shift="activeShift"
      :summary="cashierSummary"
      :live-shift="liveShiftSummary"
      :format-date-time="formatDateTime"
      :payment-type-label="paymentTypeLabel"
      @open-cash-drawer="openCashDrawerForm"
    />

    <FinanceCashDrawerTab
      v-else
      v-model:movement-type="movementType"
      v-model:movement-category="movementCategory"
      v-model:movement-amount="movementAmount"
      v-model:movement-description="movementDescription"
      v-model:recorded-by="recordedBy"
      :text="text"
      :loading="loading"
      :saving-movement="savingMovement"
      :deleting-id="deletingId"
      :active-shift="activeShift"
      :movements="movements"
      :cash-in-total="cashInTotal"
      :cash-out-total="cashOutTotal"
      :net-cash-movement="netCashMovement"
      :category-options="categoryOptions"
      :category-label="categoryLabel"
      :format-date-time="formatDateTime"
      :show-shift-badge-label="showShiftBadgeLabel"
      @submit="handleAddMovement"
      @delete="handleDeleteMovement"
    />
  </div>
</template>
