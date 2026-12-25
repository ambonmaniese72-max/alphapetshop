<script setup lang="ts">
import { computed, ref } from 'vue'
import { ChevronDown, ChevronUp, Pencil, Search, Trash2 } from 'lucide-vue-next'
import { CardContent } from '@/components/ui/card'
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
import type { CommissionDetail, CommissionRow } from '@/types/commission'

const props = defineProps<{
  rows: CommissionRow[]
  staffCategoryTotals: Record<string, Record<string, number>>
  loading: boolean
  periodLabel: string
  branchName: string
  activeCategoryFilter: string
  formatMoney: (val: number) => string
  formatRole: (role: string) => string
  formatDateTime: (iso: string | null) => string
  getCategoryLabel: (code: string) => string
}>()

const emit = defineEmits<{
  (e: 'update:activeCategoryFilter', value: string): void
  (e: 'edit', staffName: string, staffId: string, detail: CommissionDetail): void
  (e: 'delete', staffName: string, detail: CommissionDetail): void
}>()

const expandedStaffId = ref<string | null>(null)
const searchQuery = ref('')

const toggleExpand = (sid: string) => {
  expandedStaffId.value = expandedStaffId.value === sid ? null : sid
}

const availableFilterCats = computed(() => {
  const seen = new Set<string>()
  for (const r of props.rows) {
    for (const d of r.details) {
      seen.add(d.source === 'pos' ? 'pos' : (d.category || 'lainnya').toLowerCase())
    }
  }
  return Array.from(seen).map((code) => ({
    code,
    label: code === 'pos' ? 'POS Kasir' : props.getCategoryLabel(code),
  }))
})

const filteredRows = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  const cat = props.activeCategoryFilter

  return props.rows
    .map((r) => {
      const details = r.details.filter((d) => {
        const dCat = d.source === 'pos' ? 'pos' : (d.category || 'lainnya').toLowerCase()
        if (cat !== 'all' && dCat !== cat) return false
        if (!q) return true
        return (
          r.staff_name.toLowerCase().includes(q) ||
          d.description.toLowerCase().includes(q) ||
          d.source_label.toLowerCase().includes(q)
        )
      })
      if (details.length === 0) return null

      const catCount = details.reduce((s, d) => s + d.item_count, 0)
      const catSales = details.reduce((s, d) => s + (d.subtotal ?? 0), 0)
      const catPos = details
        .filter((d) => d.source === 'pos')
        .reduce((s, d) => s + d.commission_amount, 0)
      const catAdj = details
        .filter((d) => d.source !== 'pos')
        .reduce((s, d) => s + d.commission_amount, 0)

      return {
        ...r,
        total_count: catCount,
        total_sales: catSales,
        pos_commission: catPos,
        adj_commission: catAdj,
        total_commission: catPos + catAdj,
        details,
      }
    })
    .filter((x): x is CommissionRow => x !== null)
    .sort((a, b) => {
      if (a.is_pool !== b.is_pool) return a.is_pool ? 1 : -1
      return b.total_commission - a.total_commission || a.staff_name.localeCompare(b.staff_name)
    })
})

const getCategoryPills = (staffId: string) => {
  const raw = props.staffCategoryTotals[staffId] || {}
  return Object.entries(raw)
    .filter(([, amt]) => amt > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([code, amt]) => ({
      code,
      label: code === 'pos' ? 'POS' : props.getCategoryLabel(code),
      amount: amt,
    }))
}
</script>

<template>
  <CardContent class="space-y-3 pt-0">
    <!-- Filter & Search -->
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
      <div class="relative w-full sm:w-64">
        <Search class="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
        <Input
          v-model="searchQuery"
          class="h-8 pl-8 text-xs"
          placeholder="Cari nama staf / keterangan..."
        />
      </div>
      <div class="flex flex-wrap gap-1.5">
        <button
          type="button"
          class="rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors"
          :class="
            activeCategoryFilter === 'all'
              ? 'border-primary bg-primary text-primary-foreground'
              : 'border-border text-muted-foreground hover:text-foreground'
          "
          @click="emit('update:activeCategoryFilter', 'all')"
        >
          Semua
        </button>
        <button
          v-for="cat in availableFilterCats"
          :key="cat.code"
          type="button"
          class="rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors"
          :class="
            activeCategoryFilter === cat.code
              ? 'border-primary bg-primary text-primary-foreground'
              : 'border-border text-muted-foreground hover:text-foreground'
          "
          @click="emit('update:activeCategoryFilter', cat.code)"
        >
          {{ cat.label }}
        </button>
      </div>
    </div>

    <div v-if="loading" class="py-10 text-center text-sm text-muted-foreground">
      Memuat rekap komisi...
    </div>

    <div v-else-if="filteredRows.length === 0" class="py-10 text-center text-sm text-muted-foreground">
      Belum ada data komisi untuk <strong>{{ branchName }}</strong> pada periode
      <strong>{{ periodLabel }}</strong>.
    </div>

    <!-- Mobile Card View -->
    <div v-else class="md:hidden space-y-2.5">
      <div
        v-for="c in filteredRows"
        :key="`m-${c.staff_id}`"
        class="rounded-lg border border-border overflow-hidden"
      >
        <button
          type="button"
          class="w-full p-3 text-left flex items-start justify-between gap-2 hover:bg-muted/30"
          @click="toggleExpand(c.staff_id)"
        >
          <div class="min-w-0 space-y-1">
            <div class="flex items-center gap-1.5 flex-wrap">
              <span class="font-semibold text-sm">{{ c.staff_name }}</span>
              <Badge v-if="c.is_pool" variant="secondary" class="text-[10px] bg-amber-500/15 text-amber-700">
                Pool
              </Badge>
              <span v-else-if="c.staff_role" class="text-[11px] text-muted-foreground">
                ({{ formatRole(c.staff_role) }})
              </span>
            </div>
            <div class="flex flex-wrap gap-1">
              <span
                v-for="pill in getCategoryPills(c.staff_id)"
                :key="pill.code"
                class="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground"
              >
                {{ pill.label }}: {{ formatMoney(pill.amount) }}
              </span>
            </div>
          </div>
          <div class="text-right shrink-0 space-y-0.5">
            <p class="text-sm font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
              {{ formatMoney(c.total_commission) }}
            </p>
            <p class="text-[10px] text-muted-foreground flex items-center justify-end gap-0.5">
              <span>{{ c.total_count }} item</span>
              <ChevronUp v-if="expandedStaffId === c.staff_id" class="h-3.5 w-3.5" />
              <ChevronDown v-else class="h-3.5 w-3.5" />
            </p>
          </div>
        </button>

        <div v-if="expandedStaffId === c.staff_id" class="border-t border-border bg-muted/20 p-2.5 space-y-2">
          <div
            v-for="d in c.details"
            :key="d.key"
            class="rounded border border-border bg-background p-2.5 text-xs space-y-1"
          >
            <div class="flex items-start justify-between gap-2">
              <div class="min-w-0">
                <div class="flex items-center gap-1.5 flex-wrap">
                  <span class="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium">
                    {{ d.source === 'pos' ? 'POS Kasir' : getCategoryLabel(d.category) }}
                  </span>
                  <span class="text-[10px] text-muted-foreground">
                    {{ d.source_label }} • {{ d.source === 'pos' ? formatDateTime(d.paid_at) : d.entry_date || '-' }}
                  </span>
                </div>
                <p class="mt-1 font-medium break-words">{{ d.description }}</p>
              </div>
              <span class="font-bold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                {{ formatMoney(d.commission_amount) }}
              </span>
            </div>
            <div class="flex items-center justify-between text-[11px] text-muted-foreground pt-1 border-t border-dashed border-border">
              <span>
                {{ d.item_count }} item
                <span v-if="d.subtotal !== null"> • Omzet {{ formatMoney(d.subtotal) }}</span>
                <span v-if="d.commission_rate !== null"> ({{ d.commission_rate }}%)</span>
              </span>
              <div v-if="d.editable" class="flex items-center gap-1">
                <button type="button" class="p-1 hover:text-foreground" @click="emit('edit', c.staff_name, c.staff_id, d)">
                  <Pencil class="h-3.5 w-3.5" />
                </button>
                <button type="button" class="p-1 text-destructive/80 hover:text-destructive" @click="emit('delete', c.staff_name, d)">
                  <Trash2 class="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Desktop Table View -->
    <div v-if="!loading && filteredRows.length > 0" class="hidden md:block overflow-x-auto rounded-md border border-border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead class="w-8"></TableHead>
            <TableHead>Nama Staf & Rincian Sumber</TableHead>
            <TableHead class="text-right">Item</TableHead>
            <TableHead class="text-right">Omzet</TableHead>
            <TableHead class="text-right">POS Kasir</TableHead>
            <TableHead class="text-right">Manual/Import</TableHead>
            <TableHead class="text-right">Total Komisi</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <template v-for="c in filteredRows" :key="c.staff_id">
            <TableRow class="cursor-pointer hover:bg-muted/40" @click="toggleExpand(c.staff_id)">
              <TableCell class="pr-0">
                <ChevronUp v-if="expandedStaffId === c.staff_id" class="h-4 w-4 text-muted-foreground" />
                <ChevronDown v-else class="h-4 w-4 text-muted-foreground" />
              </TableCell>
              <TableCell>
                <div class="space-y-1">
                  <div class="font-medium">
                    {{ c.staff_name }}
                    <span
                      v-if="c.is_pool"
                      class="ml-1.5 inline-flex rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-300"
                    >
                      Pool
                    </span>
                    <span v-else-if="c.staff_role" class="ml-1.5 text-[11px] font-normal text-muted-foreground">
                      ({{ formatRole(c.staff_role) }})
                    </span>
                  </div>
                  <div class="flex flex-wrap gap-1">
                    <span
                      v-for="pill in getCategoryPills(c.staff_id)"
                      :key="pill.code"
                      class="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground"
                    >
                      {{ pill.label }}: {{ formatMoney(pill.amount) }}
                    </span>
                  </div>
                </div>
              </TableCell>
              <TableCell class="text-right tabular-nums">{{ c.total_count }}</TableCell>
              <TableCell class="text-right whitespace-nowrap tabular-nums">
                {{ c.total_sales > 0 ? formatMoney(c.total_sales) : '-' }}
              </TableCell>
              <TableCell class="text-right whitespace-nowrap tabular-nums">
                {{ c.pos_commission > 0 ? formatMoney(c.pos_commission) : '-' }}
              </TableCell>
              <TableCell class="text-right whitespace-nowrap tabular-nums">
                {{ c.adj_commission > 0 ? formatMoney(c.adj_commission) : '-' }}
              </TableCell>
              <TableCell class="text-right font-semibold whitespace-nowrap text-emerald-600 dark:text-emerald-400 tabular-nums">
                {{ formatMoney(c.total_commission) }}
              </TableCell>
            </TableRow>

            <TableRow v-if="expandedStaffId === c.staff_id" class="bg-muted/20">
              <TableCell class="p-3" colspan="7">
                <div class="overflow-x-auto rounded-md border border-border bg-background">
                  <table class="w-full text-xs">
                    <thead class="bg-muted/40 text-muted-foreground">
                      <tr>
                        <th class="text-left px-3 py-2 font-medium">Sumber</th>
                        <th class="text-left px-3 py-2 font-medium">Tanggal</th>
                        <th class="text-left px-3 py-2 font-medium">Kategori</th>
                        <th class="text-left px-3 py-2 font-medium">Keterangan</th>
                        <th class="text-right px-3 py-2 font-medium">Item</th>
                        <th class="text-right px-3 py-2 font-medium">Omzet</th>
                        <th class="text-right px-3 py-2 font-medium">Rate</th>
                        <th class="text-right px-3 py-2 font-medium">Komisi</th>
                        <th class="text-right px-3 py-2 font-medium">Aksi</th>
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-border">
                      <tr v-for="d in c.details" :key="d.key">
                        <td class="px-3 py-1.5 whitespace-nowrap">
                          <span
                            class="inline-flex rounded px-1.5 py-0.5 text-[10px] font-medium"
                            :class="
                              d.source === 'pos'
                                ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                                : d.source_code === 'pos_manual'
                                  ? 'bg-violet-500/15 text-violet-700 dark:text-violet-300'
                                  : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                            "
                          >
                            {{ d.source_label }}
                          </span>
                        </td>
                        <td class="px-3 py-1.5 whitespace-nowrap">
                          {{ d.source === 'pos' ? formatDateTime(d.paid_at) : d.entry_date || '-' }}
                        </td>
                        <td class="px-3 py-1.5 whitespace-nowrap">
                          {{ d.source === 'pos' ? 'POS Kasir' : getCategoryLabel(d.category) }}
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
                        <td class="px-3 py-1.5 text-right whitespace-nowrap">
                          <div v-if="d.editable" class="inline-flex items-center gap-1">
                            <button
                              type="button"
                              class="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                              title="Edit"
                              @click.stop="emit('edit', c.staff_name, c.staff_id, d)"
                            >
                              <Pencil class="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              class="rounded p-1 text-destructive/80 hover:bg-destructive/10 hover:text-destructive"
                              title="Hapus"
                              @click.stop="emit('delete', c.staff_name, d)"
                            >
                              <Trash2 class="h-3.5 w-3.5" />
                            </button>
                          </div>
                          <span v-else class="text-[10px] text-muted-foreground">Kasir POS</span>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </TableCell>
            </TableRow>
          </template>
        </TableBody>
      </Table>
    </div>
  </CardContent>
</template>