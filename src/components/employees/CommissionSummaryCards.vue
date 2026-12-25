<script setup lang="ts">
import { Card, CardContent } from '@/components/ui/card'
import { Layers, Users, Wallet, TrendingUp } from 'lucide-vue-next'
import type { CommissionCategorySummary } from '@/utils/commissionRecapBuilder'

defineProps<{
  branchName: string
  periodLabel: string
  staffCount: number
  totalItems: number
  totalSales: number
  totalPosCommission: number
  totalAdjCommission: number
  totalCommission: number
  categoryBreakdown: CommissionCategorySummary[]
  activeCategoryFilter: string
  formatMoney: (val: number) => string
}>()

const emit = defineEmits<{
  (e: 'selectCategory', code: string): void
}>()

const badgeColor = (code: string) => {
  if (code === 'pos') return 'bg-sky-500'
  if (code === 'grooming') return 'bg-violet-500'
  if (code === 'dokter' || code === 'clinic') return 'bg-emerald-500'
  if (code === 'ongkir') return 'bg-amber-500'
  if (code === 'hotel') return 'bg-pink-500'
  return 'bg-slate-400'
}
</script>

<template>
  <div class="space-y-3">
    <div class="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
      <Card class="col-span-2 lg:col-span-1 border-emerald-500/30 bg-emerald-500/5">
        <CardContent class="p-3.5 sm:pt-4">
          <div class="flex items-center justify-between text-xs text-muted-foreground">
            <span>Total Komisi Periode</span>
            <Wallet class="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
          </div>
          <p class="text-xl sm:text-2xl font-bold mt-1 text-emerald-600 dark:text-emerald-400 tabular-nums">
            {{ formatMoney(totalCommission) }}
          </p>
          <p class="text-[11px] text-muted-foreground mt-0.5 truncate">
            POS: {{ formatMoney(totalPosCommission) }} • Lain: {{ formatMoney(totalAdjCommission) }}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardContent class="p-3.5 sm:pt-4">
          <div class="flex items-center justify-between text-xs text-muted-foreground">
            <span>Staf Penerima</span>
            <Users class="h-3.5 w-3.5" />
          </div>
          <p class="text-xl font-bold mt-1 tabular-nums">{{ staffCount }}</p>
          <p class="text-[11px] text-muted-foreground mt-0.5 truncate">
            Outlet: {{ branchName }}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardContent class="p-3.5 sm:pt-4">
          <div class="flex items-center justify-between text-xs text-muted-foreground">
            <span>Total Tindakan</span>
            <Layers class="h-3.5 w-3.5" />
          </div>
          <p class="text-xl font-bold mt-1 tabular-nums">{{ totalItems }} item</p>
          <p class="text-[11px] text-muted-foreground mt-0.5 truncate">
            {{ periodLabel }}
          </p>
        </CardContent>
      </Card>

      <Card class="col-span-2 lg:col-span-1">
        <CardContent class="p-3.5 sm:pt-4">
          <div class="flex items-center justify-between text-xs text-muted-foreground">
            <span>Omzet Basis Komisi</span>
            <TrendingUp class="h-3.5 w-3.5" />
          </div>
          <p class="text-xl font-bold mt-1 tabular-nums">{{ formatMoney(totalSales) }}</p>
          <p class="text-[11px] text-muted-foreground mt-0.5 truncate">
            Terpisah dari laporan Keuangan
          </p>
        </CardContent>
      </Card>
    </div>

    <div
      v-if="categoryBreakdown.length > 0"
      class="rounded-lg border border-border bg-card p-3 space-y-2.5"
    >
      <div class="flex items-center justify-between gap-2">
        <p class="text-xs font-semibold">Ringkasan per Kategori</p>
        <span class="text-[11px] text-muted-foreground">Klik kartu untuk memfilter daftar staf</span>
      </div>
      <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
        <button
          v-for="cat in categoryBreakdown"
          :key="cat.code"
          type="button"
          class="text-left rounded-md border p-2.5 transition-colors space-y-1"
          :class="
            activeCategoryFilter === cat.code
              ? 'border-primary bg-primary/5 ring-1 ring-primary/30'
              : 'border-border hover:bg-muted/40'
          "
          @click="emit('selectCategory', activeCategoryFilter === cat.code ? 'all' : cat.code)"
        >
          <div class="flex items-center justify-between gap-1">
            <span class="text-[11px] font-medium truncate">{{ cat.label }}</span>
            <span class="text-[10px] text-muted-foreground tabular-nums">{{ cat.sharePct }}%</span>
          </div>
          <p class="text-xs font-bold tabular-nums">{{ formatMoney(cat.amount) }}</p>
          <div class="h-1 w-full rounded-full bg-muted overflow-hidden">
            <div
              class="h-full rounded-full"
              :class="badgeColor(cat.code)"
              :style="{ width: `${Math.min(100, Math.max(4, cat.sharePct))}%` }"
            />
          </div>
          <p class="text-[10px] text-muted-foreground">{{ cat.count }} item</p>
        </button>
      </div>
    </div>
  </div>
</template>