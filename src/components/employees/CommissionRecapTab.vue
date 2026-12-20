<script setup lang="ts">
import { onMounted, ref, toRef, watch } from 'vue'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { ChevronDown, ChevronUp, Download } from 'lucide-vue-next'
import type { CommissionEmployeeLite } from '@/types/commission'
import { useCommissionRecap } from '@/composables/useCommissionRecap'

const props = defineProps<{
  month: string
  employees: CommissionEmployeeLite[]
  formatMoney: (val: number) => string
  formatRole: (role: string) => string
  formatDateTime: (iso: string | null) => string
  getMonthRange: (month: string) => { startIso: string; endIso: string }
  downloadCsv: (rows: (string | number)[][], filename: string) => void
}>()

const emit = defineEmits<{
  'update:month': [value: string]
}>()

const expandedStaffId = ref<string | null>(null)

const {
  rows,
  poolRows,
  loading,
  errorMsg,
  totalStaffItems,
  totalPosSales,
  totalPosCommission,
  totalAdjCommission,
  totalStaffCommission,
  totalPoolItems,
  totalPoolCommission,
  grandTotalItems,
  grandTotalCommission,
  fetchRecap,
  exportCsv,
} = useCommissionRecap({
  employees: toRef(props, 'employees'),
  month: toRef(props, 'month'),
  getMonthRange: props.getMonthRange,
  formatRole: props.formatRole,
  formatDateTime: props.formatDateTime,
  downloadCsv: props.downloadCsv,
})

const toggleExpand = (sid: string) => {
  expandedStaffId.value = expandedStaffId.value === sid ? null : sid
}

const onMonthUpdate = (val: string | number) => {
  const next = String(val || '').trim()
  if (/^\d{4}-\d{2}$/.test(next) && next !== props.month) {
    emit('update:month', next)
  }
}

watch(
  () => props.month,
  () => {
    expandedStaffId.value = null
    fetchRecap()
  }
)

onMounted(fetchRecap)

defineExpose({
  refresh: fetchRecap,
})
</script>

<template>
  <div class="space-y-4">
    <div
      v-if="errorMsg"
      class="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
    >
      {{ errorMsg }}
    </div>

    <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
      <Card>
        <CardContent class="pt-4">
          <p class="text-xs text-muted-foreground">Total Item Komisi Staf</p>
          <p class="text-xl font-semibold mt-0.5">{{ totalStaffItems }} item</p>
          <p v-if="totalPoolItems > 0" class="text-[11px] text-muted-foreground mt-0.5">
            + {{ totalPoolItems }} item pool (Total: {{ grandTotalItems }} item)
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardContent class="pt-4">
          <p class="text-xs text-muted-foreground">Omzet Tercatat (POS Lunas)</p>
          <p class="text-xl font-semibold mt-0.5">{{ formatMoney(totalPosSales) }}</p>
          <p class="text-[11px] text-muted-foreground mt-0.5">
            Data Majoo tidak dicatat ke omzet / invoices
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardContent class="pt-4">
          <p class="text-xs text-muted-foreground">Total Komisi Staf Aktif</p>
          <p class="text-xl font-semibold mt-0.5 text-emerald-600 dark:text-emerald-400">
            {{ formatMoney(totalStaffCommission) }}
          </p>
          <p class="text-[11px] text-muted-foreground mt-0.5">
            POS: {{ formatMoney(totalPosCommission) }}
            <template v-if="totalAdjCommission > 0">
              • Migrasi: {{ formatMoney(totalAdjCommission) }}
            </template>
          </p>
        </CardContent>
      </Card>
    </div>

    <Card>
      <CardHeader class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-2">
        <div>
          <CardTitle class="text-base">Rekap Komisi per Staf</CardTitle>
          <p class="text-xs text-muted-foreground mt-0.5">
            Mencakup dokter, grooming, ongkir, dan komisi nominal bebas (POS + migrasi historis).
          </p>
        </div>
        <div class="flex items-center gap-2">
          <Input
            :model-value="month"
            type="month"
            class="w-40 h-8 text-xs"
            @update:model-value="onMonthUpdate"
          />
          <Button
            variant="outline"
            size="sm"
            class="gap-1.5 h-8 text-xs"
            :disabled="rows.length === 0 && poolRows.length === 0"
            @click="exportCsv"
          >
            <Download class="h-3.5 w-3.5" /> CSV
          </Button>
        </div>
      </CardHeader>
      <CardContent class="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead class="w-8"></TableHead>
              <TableHead>Nama Staf</TableHead>
              <TableHead class="text-right">Jumlah Item</TableHead>
              <TableHead class="text-right">Komisi POS</TableHead>
              <TableHead class="text-right">Migrasi Majoo</TableHead>
              <TableHead class="text-right">Total Komisi</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow v-if="loading">
              <TableCell colspan="6" class="text-center py-8 text-sm text-muted-foreground">
                Memuat rekap komisi...
              </TableCell>
            </TableRow>

            <template v-else-if="rows.length > 0">
              <template v-for="c in rows" :key="c.staff_id">
                <TableRow class="cursor-pointer hover:bg-muted/40" @click="toggleExpand(c.staff_id)">
                  <TableCell class="pr-0">
                    <ChevronUp v-if="expandedStaffId === c.staff_id" class="h-4 w-4 text-muted-foreground" />
                    <ChevronDown v-else class="h-4 w-4 text-muted-foreground" />
                  </TableCell>
                  <TableCell class="font-medium">
                    {{ c.staff_name }}
                    <span v-if="c.staff_role" class="ml-1.5 text-[11px] font-normal text-muted-foreground">
                      ({{ formatRole(c.staff_role) }})
                    </span>
                  </TableCell>
                  <TableCell class="text-right">
                    <span>{{ c.total_count }}</span>
                    <span
                      v-if="c.pos_count > 0 && c.adj_count > 0"
                      class="block text-[10px] text-muted-foreground"
                    >
                      POS {{ c.pos_count }} • Majoo {{ c.adj_count }}
                    </span>
                  </TableCell>
                  <TableCell class="text-right whitespace-nowrap">
                    {{ c.pos_commission > 0 ? formatMoney(c.pos_commission) : '-' }}
                    <span
                      v-if="c.pos_sales > 0"
                      class="block text-[10px] text-muted-foreground"
                    >
                      Omzet {{ formatMoney(c.pos_sales) }}
                    </span>
                  </TableCell>
                  <TableCell class="text-right whitespace-nowrap">
                    {{ c.adj_commission > 0 ? formatMoney(c.adj_commission) : '-' }}
                  </TableCell>
                  <TableCell class="text-right font-semibold whitespace-nowrap text-emerald-600 dark:text-emerald-400">
                    {{ formatMoney(c.total_commission) }}
                  </TableCell>
                </TableRow>

                <TableRow v-if="expandedStaffId === c.staff_id" class="bg-muted/20">
                  <TableCell colspan="6" class="p-3">
                    <div class="overflow-x-auto rounded-md border border-border bg-background">
                      <table class="w-full text-xs">
                        <thead class="bg-muted/40 text-muted-foreground">
                          <tr>
                            <th class="text-left px-3 py-2 font-medium">Sumber</th>
                            <th class="text-left px-3 py-2 font-medium">Tanggal / Periode</th>
                            <th class="text-left px-3 py-2 font-medium">Invoice / Pelanggan</th>
                            <th class="text-left px-3 py-2 font-medium">Keterangan</th>
                            <th class="text-right px-3 py-2 font-medium">Item</th>
                            <th class="text-right px-3 py-2 font-medium">Subtotal</th>
                            <th class="text-right px-3 py-2 font-medium">Rate</th>
                            <th class="text-right px-3 py-2 font-medium">Komisi</th>
                          </tr>
                        </thead>
                        <tbody class="divide-y divide-border">
                          <tr v-for="d in c.details" :key="d.key">
                            <td class="px-3 py-1.5 whitespace-nowrap">
                              <span
                                class="inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-medium"
                                :class="
                                  d.source === 'pos'
                                    ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                                    : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                "
                              >
                                {{ d.source_label }}
                              </span>
                            </td>
                            <td class="px-3 py-1.5 whitespace-nowrap">
                              {{ d.source === 'pos' ? formatDateTime(d.paid_at) : (d.period_label || month) }}
                            </td>
                            <td class="px-3 py-1.5 whitespace-nowrap">
                              <template v-if="d.source === 'pos'">
                                <span class="font-mono">{{ d.invoice_id ? `INV-${d.invoice_id.slice(0, 8).toUpperCase()}` : '-' }}</span>
                                <span class="block text-[10px] text-muted-foreground">{{ d.customer_name }}</span>
                              </template>
                              <span v-else class="text-muted-foreground">-</span>
                            </td>
                            <td class="px-3 py-1.5">{{ d.description }}</td>
                            <td class="px-3 py-1.5 text-right whitespace-nowrap">{{ d.item_count }}</td>
                            <td class="px-3 py-1.5 text-right whitespace-nowrap">
                              {{ d.subtotal !== null ? formatMoney(d.subtotal) : '-' }}
                            </td>
                            <td class="px-3 py-1.5 text-right whitespace-nowrap">
                              {{ d.commission_rate !== null ? `${d.commission_rate}%` : '-' }}
                            </td>
                            <td class="px-3 py-1.5 text-right font-medium whitespace-nowrap text-emerald-600 dark:text-emerald-400">
                              {{ formatMoney(d.commission_amount) }}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </TableCell>
                </TableRow>
              </template>
            </template>

            <TableRow v-else>
              <TableCell colspan="6" class="text-center py-8 text-sm text-muted-foreground">
                Belum ada komisi POS lunas maupun migrasi historis pada bulan ini.
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </CardContent>
    </Card>

    <Card v-if="!loading && poolRows.length > 0">
      <CardHeader class="pb-2">
        <CardTitle class="text-sm">Akun Pool Historis (Di Luar Dropdown POS)</CardTitle>
        <p class="text-xs text-muted-foreground">
          Disimpan terpisah supaya nama akun pool tidak mengotori dropdown staf di kasir POS.
        </p>
      </CardHeader>
      <CardContent class="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Nama Akun Pool</TableHead>
              <TableHead>Periode</TableHead>
              <TableHead class="text-right">Jumlah Item</TableHead>
              <TableHead class="text-right">Komisi</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow v-for="p in poolRows" :key="p.id">
              <TableCell class="font-medium">{{ p.label }}</TableCell>
              <TableCell class="text-xs text-muted-foreground">{{ p.period_label || month }}</TableCell>
              <TableCell class="text-right">{{ p.item_count }}</TableCell>
              <TableCell class="text-right font-medium">{{ formatMoney(p.commission_amount) }}</TableCell>
            </TableRow>
            <TableRow class="bg-muted/30 font-semibold">
              <TableCell colspan="2">Grand Total Keseluruhan (Staf + Pool)</TableCell>
              <TableCell class="text-right">{{ grandTotalItems }} item</TableCell>
              <TableCell class="text-right text-emerald-600 dark:text-emerald-400">
                {{ formatMoney(grandTotalCommission) }}
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  </div>
</template>