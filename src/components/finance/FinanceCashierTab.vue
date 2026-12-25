<script setup lang="ts">
import type { CashierShift } from '@/components/billing/CashierShiftModal.vue'
import type {
  FinanceKpiSummary,
  FinanceLiveShiftSummary,
  InvoicePaymentRow,
  InvoicePaymentType,
  InvoiceSummaryRow,
} from '@/types/finance'
import { formatRp, getJoinedInvoice, shortInv, type FinanceText } from '@/utils/finance'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Plus } from 'lucide-vue-next'

defineProps<{
  text: FinanceText
  loading: boolean
  payments: InvoicePaymentRow[]
  voidInvoices: InvoiceSummaryRow[]
  shifts: CashierShift[]
  activeShift: CashierShift | null
  summary: FinanceKpiSummary
  liveShift: FinanceLiveShiftSummary
  formatDateTime: (iso: string) => string
  paymentTypeLabel: (type: InvoicePaymentType) => string
}>()

const emit = defineEmits<{
  (e: 'open-cash-drawer'): void
}>()
</script>

<template>
  <div class="space-y-4">
    <!-- KPI Cards -->
    <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
      <Card>
        <CardHeader class="pb-1 pt-4 px-4">
          <CardTitle class="text-xs font-medium text-muted-foreground">{{ text.kpiRevenue }}</CardTitle>
        </CardHeader>
        <CardContent class="px-4 pb-4 space-y-1">
          <p class="text-lg sm:text-xl font-bold">{{ formatRp(summary.totalRevenue) }}</p>
          <p class="text-[11px] text-muted-foreground">
            {{ payments.length }} {{ text.paySuffix }} ({{ summary.uniqueInvoiceCount }} {{ text.invSuffix }})
            <span v-if="summary.depositTotal > 0"> &middot; {{ text.dpLabel }} {{ formatRp(summary.depositTotal) }}</span>
            <span v-if="voidInvoices.length > 0" class="text-destructive">
              &middot; {{ voidInvoices.length }} {{ text.voidLabel }} ({{ formatRp(summary.voidTotal) }})
            </span>
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader class="pb-1 pt-4 px-4">
          <CardTitle class="text-xs font-medium text-muted-foreground">{{ text.kpiCash }}</CardTitle>
        </CardHeader>
        <CardContent class="px-4 pb-4 space-y-1">
          <p class="text-lg sm:text-xl font-bold">{{ formatRp(summary.cashSalesTotal) }}</p>
          <p class="text-[11px] text-muted-foreground">
            <template v-if="summary.cashDepositTotal > 0">
              {{ text.dpCashLabel }} {{ formatRp(summary.cashDepositTotal) }} &middot;
            </template>
            {{ text.cashIn }}: +{{ formatRp(summary.cashInTotal) }}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader class="pb-1 pt-4 px-4">
          <CardTitle class="text-xs font-medium text-muted-foreground">{{ text.kpiNonCash }}</CardTitle>
        </CardHeader>
        <CardContent class="px-4 pb-4 space-y-1">
          <p class="text-lg sm:text-xl font-bold">{{ formatRp(summary.nonCashSalesTotal) }}</p>
          <p class="text-[11px] text-muted-foreground">
            QRIS {{ formatRp(summary.qrisSalesTotal) }} &middot; Trf {{ formatRp(summary.transferSalesTotal) }}
            <span v-if="summary.cardSalesTotal > 0"> &middot; Card {{ formatRp(summary.cardSalesTotal) }}</span>
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader class="pb-1 pt-4 px-4">
          <CardTitle class="text-xs font-medium text-muted-foreground">{{ text.kpiNetCash }}</CardTitle>
        </CardHeader>
        <CardContent class="px-4 pb-4 space-y-1">
          <p
            class="text-lg sm:text-xl font-bold"
            :class="summary.netCashMovement < 0 ? 'text-destructive' : summary.netCashMovement > 0 ? 'text-emerald-600 dark:text-emerald-400' : ''"
          >
            {{ summary.netCashMovement > 0 ? `+${formatRp(summary.netCashMovement)}` : formatRp(summary.netCashMovement) }}
          </p>
          <p class="text-[11px] text-muted-foreground">
            {{ text.cashOut }}: -{{ formatRp(summary.cashOutTotal) }}
          </p>
        </CardContent>
      </Card>
    </div>

    <!-- Active Shift Live Card -->
    <Card>
      <CardHeader class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3">
        <div class="flex items-center gap-2">
          <CardTitle class="text-base">{{ text.activeShiftTitle }}</CardTitle>
          <Badge v-if="activeShift" variant="default" class="text-[10px]">{{ text.statusOpen }}</Badge>
        </div>
        <Button size="sm" variant="outline" class="gap-1.5 w-fit" @click="emit('open-cash-drawer')">
          <Plus class="h-3.5 w-3.5" />
          <span>{{ text.addMovementShortcut }}</span>
        </Button>
      </CardHeader>
      <CardContent>
        <div v-if="!activeShift" class="py-4 text-sm text-muted-foreground">
          {{ text.noActiveShift }}
        </div>
        <div v-else class="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
          <div class="rounded-md bg-muted/50 p-2.5">
            <p class="text-muted-foreground">{{ text.cashierLabel }}</p>
            <p class="font-semibold text-sm mt-0.5">{{ activeShift.opened_by }}</p>
            <p class="text-[10px] text-muted-foreground">{{ formatDateTime(activeShift.opened_at) }}</p>
          </div>
          <div class="rounded-md bg-muted/50 p-2.5">
            <p class="text-muted-foreground">{{ text.openingCash }}</p>
            <p class="font-semibold text-sm mt-0.5">{{ formatRp(activeShift.opening_cash) }}</p>
          </div>
          <div class="rounded-md bg-muted/50 p-2.5">
            <p class="text-muted-foreground">{{ text.liveCashSales }}</p>
            <p class="font-semibold text-sm mt-0.5">{{ formatRp(liveShift.cashSales) }}</p>
            <p class="text-[10px] text-muted-foreground">
              {{ liveShift.txCount }} {{ text.paySuffix }}
              <span v-if="liveShift.cashDeposit > 0"> &middot; {{ text.dpLabel }} {{ formatRp(liveShift.cashDeposit) }}</span>
            </p>
          </div>
          <div class="rounded-md bg-muted/50 p-2.5">
            <p class="text-muted-foreground">{{ text.liveNonCash }}</p>
            <p class="font-semibold text-sm mt-0.5">{{ formatRp(liveShift.nonCashSales) }}</p>
            <p v-if="liveShift.depositTotal > 0 || liveShift.settlementTotal > 0" class="text-[10px] text-muted-foreground">
              <span v-if="liveShift.depositTotal > 0">{{ text.dpLabel }} {{ formatRp(liveShift.depositTotal) }}</span>
              <span v-if="liveShift.depositTotal > 0 && liveShift.settlementTotal > 0"> &middot; </span>
              <span v-if="liveShift.settlementTotal > 0">{{ text.typeSettlement }} {{ formatRp(liveShift.settlementTotal) }}</span>
            </p>
          </div>
          <div class="rounded-md bg-muted/50 p-2.5">
            <p class="text-muted-foreground">{{ text.cashIn }} / {{ text.cashOut }}</p>
            <p class="font-semibold text-[11px] text-emerald-600 dark:text-emerald-400 mt-0.5">
              +{{ formatRp(liveShift.cashIn) }}
            </p>
            <p class="font-semibold text-[11px] text-destructive">
              -{{ formatRp(liveShift.cashOut) }}
            </p>
          </div>
          <div class="rounded-md border border-primary/30 bg-primary/5 p-2.5">
            <p class="text-muted-foreground">{{ text.expectedDrawer }}</p>
            <p class="font-bold text-sm text-primary mt-0.5">{{ formatRp(liveShift.expectedCash) }}</p>
          </div>
        </div>
      </CardContent>
    </Card>

    <!-- Shift History Table -->
    <Card>
      <CardHeader class="pb-2">
        <CardTitle class="text-base">{{ text.shiftHistoryTitle }}</CardTitle>
      </CardHeader>
      <CardContent>
        <div v-if="!loading && shifts.length === 0" class="py-8 text-center text-sm text-muted-foreground">
          {{ text.emptyShifts }}
        </div>
        <div v-else class="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{{ text.colOpened }}</TableHead>
                <TableHead>{{ text.colClosed }}</TableHead>
                <TableHead>{{ text.colCashier }}</TableHead>
                <TableHead>{{ text.colStatus }}</TableHead>
                <TableHead class="text-right">{{ text.colOpening }}</TableHead>
                <TableHead class="text-right">{{ text.colExpected }}</TableHead>
                <TableHead class="text-right">{{ text.colActual }}</TableHead>
                <TableHead class="text-right">{{ text.colDiff }}</TableHead>
                <TableHead>{{ text.colNotes }}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow v-for="s in shifts" :key="s.id">
                <TableCell class="text-xs whitespace-nowrap">{{ formatDateTime(s.opened_at) }}</TableCell>
                <TableCell class="text-xs whitespace-nowrap text-muted-foreground">
                  {{ s.closed_at ? formatDateTime(s.closed_at) : '-' }}
                </TableCell>
                <TableCell class="font-medium text-sm">{{ s.opened_by }}</TableCell>
                <TableCell>
                  <Badge :variant="s.status === 'open' ? 'default' : 'outline'" class="text-[10px]">
                    {{ s.status === 'open' ? text.statusOpen : text.statusClosed }}
                  </Badge>
                </TableCell>
                <TableCell class="text-right font-mono text-xs whitespace-nowrap">
                  {{ formatRp(Number(s.opening_cash || 0)) }}
                </TableCell>
                <TableCell class="text-right font-mono text-xs whitespace-nowrap">
                  {{
                    s.status === 'open' && activeShift?.id === s.id
                      ? formatRp(liveShift.expectedCash)
                      : s.expected_cash !== null
                        ? formatRp(Number(s.expected_cash))
                        : '-'
                  }}
                </TableCell>
                <TableCell class="text-right font-mono text-xs whitespace-nowrap">
                  {{ s.actual_cash !== null ? formatRp(Number(s.actual_cash)) : '-' }}
                </TableCell>
                <TableCell class="text-right whitespace-nowrap">
                  <template v-if="s.cash_difference !== null">
                    <Badge
                      :variant="Number(s.cash_difference) < 0 ? 'destructive' : 'secondary'"
                      class="font-mono text-[10px]"
                    >
                      {{
                        Number(s.cash_difference) === 0
                          ? text.exact
                          : Number(s.cash_difference) > 0
                            ? `+${formatRp(Number(s.cash_difference))}`
                            : formatRp(Number(s.cash_difference))
                      }}
                    </Badge>
                  </template>
                  <span v-else class="text-xs text-muted-foreground">-</span>
                </TableCell>
                <TableCell class="text-xs text-muted-foreground max-w-[200px] truncate">
                  {{ s.notes || '-' }}
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>

    <!-- Incoming Payments Breakdown (Full / DP / Settlement) -->
    <Card>
      <CardHeader class="pb-2">
        <CardTitle class="text-base">{{ text.paymentsTitle }}</CardTitle>
      </CardHeader>
      <CardContent>
        <div v-if="!loading && payments.length === 0" class="py-8 text-center text-sm text-muted-foreground">
          {{ text.emptyPayments }}
        </div>
        <div v-else class="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{{ text.colTime }}</TableHead>
                <TableHead>{{ text.colInvoice }}</TableHead>
                <TableHead>{{ text.colCustomer }}</TableHead>
                <TableHead>{{ text.colPayType }}</TableHead>
                <TableHead>{{ text.colMethod }}</TableHead>
                <TableHead>{{ text.colCashier }}</TableHead>
                <TableHead class="text-right">{{ text.colAmount }}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow v-for="p in payments" :key="p.id">
                <TableCell class="text-xs whitespace-nowrap">{{ formatDateTime(p.created_at) }}</TableCell>
                <TableCell class="font-mono text-xs font-medium whitespace-nowrap">{{ shortInv(p.invoice_id) }}</TableCell>
                <TableCell class="text-sm">{{ getJoinedInvoice(p)?.customer_name || text.walkIn }}</TableCell>
                <TableCell>
                  <Badge
                    variant="outline"
                    class="text-[10px] uppercase"
                    :class="
                      p.payment_type === 'deposit'
                        ? 'border-amber-500/50 bg-amber-500/10 text-amber-600 dark:text-amber-400'
                        : p.payment_type === 'settlement'
                          ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                          : ''
                    "
                  >
                    {{ paymentTypeLabel(p.payment_type) }}
                  </Badge>
                </TableCell>
                <TableCell>
                  <Badge variant="secondary" class="text-[10px] uppercase">{{ p.payment_method }}</Badge>
                </TableCell>
                <TableCell class="text-xs text-muted-foreground whitespace-nowrap">{{ p.created_by || 'kasir' }}</TableCell>
                <TableCell class="text-right font-mono text-xs font-semibold whitespace-nowrap">
                  {{ formatRp(Number(p.amount || 0)) }}
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  </div>
</template>
