<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import * as XLSX from 'xlsx'
import { supabase } from '@/lib/supabase'
import { useActiveBranch } from '@/composables/useActiveBranch'
import type { RetailProduct, ClinicMedicine } from '@/types/database'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  RefreshCw,
  ChevronDown,
  ChevronRight,
  Download,
  ClipboardList,
  ArrowLeftRight,
} from 'lucide-vue-next'

interface SessionRow {
  id: string
  session_code: string
  scope: 'all' | 'retail' | 'medicine'
  status: 'draft' | 'finalized' | 'cancelled'
  notes: string | null
  created_by: string
  finalized_by: string | null
  created_at: string
  finalized_at: string | null
}

interface SessionItemRow {
  id: string
  session_id: string
  item_type: 'retail' | 'medicine'
  reference_id: string
  item_name: string
  unit: string
  barcode_snapshot: string | null
  system_stock_at_start: number
  physical_stock: number
  system_stock_at_finalize: number | null
  qty_change: number | null
  reason: string | null
}

interface MovementRow {
  id: string
  item_type: string
  reference_id: string
  movement_type: string
  qty_change: number
  stock_before: number
  stock_after: number
  reference_note: string | null
  created_by: string | null
  created_at: string
}

const props = defineProps<{
  retailProducts: RetailProduct[]
  clinicMedicines: ClinicMedicine[]
  refreshKey: number
}>()

const emit = defineEmits<{
  (e: 'error', msg: string): void
}>()

const { activeBranchId, activeBranch } = useActiveBranch()

const subTab = ref<'sessions' | 'movements'>('sessions')
const loading = ref(false)
const sessions = ref<SessionRow[]>([])
const movements = ref<MovementRow[]>([])
const expandedId = ref<string | null>(null)
const itemsCache = ref<Record<string, SessionItemRow[]>>({})
const loadingItemsId = ref<string | null>(null)
let fetchSeq = 0

const itemLookup = computed(() => {
  const map = new Map<string, { name: string; unit: string }>()
  for (const r of props.retailProducts) {
    map.set(`retail:${r.id}`, { name: r.name, unit: r.unit })
  }
  for (const m of props.clinicMedicines) {
    map.set(`medicine:${m.id}`, { name: m.name, unit: m.base_unit })
  }
  return map
})

const getMovementName = (m: MovementRow) =>
  itemLookup.value.get(`${m.item_type}:${m.reference_id}`)?.name || `#${m.reference_id.slice(0, 8)}`

const getMovementUnit = (m: MovementRow) =>
  itemLookup.value.get(`${m.item_type}:${m.reference_id}`)?.unit || ''

const formatDateTime = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '-'

const fetchHistory = async () => {
  const seq = ++fetchSeq
  const branch = activeBranchId.value
  loading.value = true
  try {
    const [sRes, mRes] = await Promise.all([
      supabase
        .from('stock_opname_sessions')
        .select('*')
        .eq('branch_id', branch)
        .order('created_at', { ascending: false })
        .limit(50),
      supabase
        .from('stock_movements')
        .select('*')
        .eq('branch_id', branch)
        .order('created_at', { ascending: false })
        .limit(100),
    ])
    if (seq !== fetchSeq) return
    if (sRes.error) throw sRes.error
    if (mRes.error) throw mRes.error
    sessions.value = (sRes.data ?? []) as SessionRow[]
    movements.value = (mRes.data ?? []) as MovementRow[]
  } catch (err: any) {
    if (seq !== fetchSeq) return
    emit('error', err.message || 'Gagal memuat riwayat opname.')
  } finally {
    if (seq === fetchSeq) loading.value = false
  }
}

const loadSessionItems = async (sessionId: string) => {
  if (itemsCache.value[sessionId]) return itemsCache.value[sessionId]
  const branch = activeBranchId.value
  loadingItemsId.value = sessionId
  try {
    const { data, error } = await supabase
      .from('stock_opname_items')
      .select('*')
      .eq('session_id', sessionId)
      .eq('branch_id', branch)
      .order('item_name')
    if (error) throw error
    if (branch !== activeBranchId.value) return []
    const rows = (data ?? []) as SessionItemRow[]
    itemsCache.value[sessionId] = rows
    return rows
  } catch (err: any) {
    emit('error', err.message || 'Gagal memuat detail item sesi.')
    return []
  } finally {
    if (loadingItemsId.value === sessionId) loadingItemsId.value = null
  }
}

const toggleExpand = async (sessionId: string) => {
  if (expandedId.value === sessionId) {
    expandedId.value = null
    return
  }
  expandedId.value = sessionId
  await loadSessionItems(sessionId)
}

const exportSessionExcel = async (s: SessionRow) => {
  const rows = (await loadSessionItems(s.id)) ?? []
  const data = rows.map((r) => ({
    Outlet: activeBranch.value.name,
    KodeSesi: s.session_code,
    Jenis: r.item_type === 'retail' ? 'Retail' : 'Obat Klinik',
    Barcode: r.barcode_snapshot || '',
    Nama: r.item_name,
    Satuan: r.unit,
    StokAwal: r.system_stock_at_start,
    StokSaatFinalisasi: r.system_stock_at_finalize ?? '',
    StokFisik: r.physical_stock,
    Selisih: r.qty_change ?? Number((r.physical_stock - r.system_stock_at_start).toFixed(2)),
    Alasan: r.reason || '',
  }))
  const ws = XLSX.utils.json_to_sheet(data)
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Opname')
  XLSX.writeFile(wb, `${activeBranchId.value}-${s.session_code}.xlsx`)
}

watch(activeBranchId, () => {
  expandedId.value = null
  itemsCache.value = {}
  sessions.value = []
  movements.value = []
  fetchHistory()
})

watch(
  () => props.refreshKey,
  () => {
    itemsCache.value = {}
    fetchHistory()
  }
)

onMounted(fetchHistory)
</script>

<template>
  <Card>
    <CardHeader class="pb-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
      <div class="flex flex-wrap items-center gap-2">
        <CardTitle class="text-base">
          Riwayat & Audit Stok
          <span class="text-xs font-normal text-muted-foreground">— {{ activeBranch.name }}</span>
        </CardTitle>
        <div class="inline-flex rounded-md border border-border p-0.5 bg-muted/40">
          <button
            type="button"
            class="px-2.5 py-1 text-xs font-medium rounded-sm inline-flex items-center gap-1"
            :class="subTab === 'sessions' ? 'bg-background shadow-sm text-foreground' : 'text-muted-foreground'"
            @click="subTab = 'sessions'"
          >
            <ClipboardList class="h-3.5 w-3.5" />
            <span>Sesi Opname</span>
          </button>
          <button
            type="button"
            class="px-2.5 py-1 text-xs font-medium rounded-sm inline-flex items-center gap-1"
            :class="subTab === 'movements' ? 'bg-background shadow-sm text-foreground' : 'text-muted-foreground'"
            @click="subTab = 'movements'"
          >
            <ArrowLeftRight class="h-3.5 w-3.5" />
            <span>Mutasi Stok</span>
          </button>
        </div>
      </div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        class="gap-1.5 h-8 w-fit"
        :disabled="loading"
        @click="itemsCache = {}; fetchHistory()"
      >
        <RefreshCw class="h-3.5 w-3.5" :class="loading ? 'animate-spin' : ''" />
        <span>Muat Ulang</span>
      </Button>
    </CardHeader>

    <CardContent class="p-0 overflow-x-auto">
      <template v-if="subTab === 'sessions'">
        <div v-if="!loading && sessions.length === 0" class="p-8 text-center text-sm text-muted-foreground">
          Belum ada riwayat sesi stock opname di {{ activeBranch.name }}.
        </div>
        <div v-else class="divide-y divide-border">
          <div v-for="s in sessions" :key="s.id">
            <div
              class="px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 hover:bg-muted/30 cursor-pointer"
              @click="toggleExpand(s.id)"
            >
              <div class="flex items-start gap-2 min-w-0">
                <ChevronDown v-if="expandedId === s.id" class="h-4 w-4 mt-0.5 text-muted-foreground shrink-0" />
                <ChevronRight v-else class="h-4 w-4 mt-0.5 text-muted-foreground shrink-0" />
                <div class="min-w-0 space-y-0.5">
                  <div class="flex flex-wrap items-center gap-2">
                    <span class="font-mono text-xs font-semibold">{{ s.session_code }}</span>
                    <Badge
                      :variant="s.status === 'finalized' ? 'default' : s.status === 'draft' ? 'secondary' : 'outline'"
                      class="text-[10px] uppercase"
                    >
                      {{ s.status }}
                    </Badge>
                    <Badge variant="outline" class="text-[10px] capitalize">{{ s.scope }}</Badge>
                  </div>
                  <p class="text-xs text-muted-foreground">
                    Mulai: {{ formatDateTime(s.created_at) }} oleh {{ s.created_by }}
                    <span v-if="s.finalized_at"> &middot; Selesai: {{ formatDateTime(s.finalized_at) }} ({{ s.finalized_by || 'staff' }})</span>
                  </p>
                  <p v-if="s.notes" class="text-xs text-foreground">{{ s.notes }}</p>
                </div>
              </div>

              <Button
                v-if="s.status !== 'cancelled'"
                type="button"
                variant="outline"
                size="sm"
                class="h-7 text-xs gap-1 shrink-0 w-fit"
                @click.stop="exportSessionExcel(s)"
              >
                <Download class="h-3.5 w-3.5" />
                <span>Excel</span>
              </Button>
            </div>

            <div v-if="expandedId === s.id" class="bg-muted/20 border-t border-border px-4 py-3">
              <div v-if="loadingItemsId === s.id" class="text-xs text-muted-foreground py-2">Memuat detail...</div>
              <div v-else-if="!itemsCache[s.id]?.length" class="text-xs text-muted-foreground py-2">
                Tidak ada item tercatat di sesi ini.
              </div>
              <table v-else class="w-full text-xs">
                <thead class="text-muted-foreground border-b border-border">
                  <tr>
                    <th class="text-left py-1.5 pr-2 font-medium">Item</th>
                    <th class="text-right py-1.5 px-2 font-medium">Awal</th>
                    <th class="text-right py-1.5 px-2 font-medium">Saat Final</th>
                    <th class="text-right py-1.5 px-2 font-medium">Fisik</th>
                    <th class="text-right py-1.5 px-2 font-medium">Selisih</th>
                    <th class="text-left py-1.5 pl-2 font-medium">Alasan</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-border/60">
                  <tr v-for="it in itemsCache[s.id]" :key="it.id">
                    <td class="py-1.5 pr-2">
                      <span class="font-medium">{{ it.item_name }}</span>
                      <span v-if="it.barcode_snapshot" class="block font-mono text-[10px] text-muted-foreground">{{ it.barcode_snapshot }}</span>
                    </td>
                    <td class="py-1.5 px-2 text-right font-mono">{{ it.system_stock_at_start }} {{ it.unit }}</td>
                    <td class="py-1.5 px-2 text-right font-mono text-muted-foreground">
                      {{ it.system_stock_at_finalize !== null ? `${it.system_stock_at_finalize} ${it.unit}` : '-' }}
                    </td>
                    <td class="py-1.5 px-2 text-right font-mono font-semibold">{{ it.physical_stock }} {{ it.unit }}</td>
                    <td
                      class="py-1.5 px-2 text-right font-mono font-semibold"
                      :class="(it.qty_change ?? 0) < 0 ? 'text-destructive' : (it.qty_change ?? 0) > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground'"
                    >
                      {{
                        it.qty_change !== null
                          ? it.qty_change > 0 ? `+${it.qty_change}` : it.qty_change
                          : Number((it.physical_stock - it.system_stock_at_start).toFixed(2))
                      }}
                    </td>
                    <td class="py-1.5 pl-2 text-muted-foreground">{{ it.reason || '-' }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </template>

      <template v-else>
        <div v-if="!loading && movements.length === 0" class="p-8 text-center text-sm text-muted-foreground">
          Belum ada catatan mutasi stok di {{ activeBranch.name }}.
        </div>
        <table v-else class="w-full text-xs">
          <thead class="border-b border-border text-muted-foreground">
            <tr>
              <th class="text-left font-medium px-4 py-2.5">Waktu</th>
              <th class="text-left font-medium px-4 py-2.5">Produk / Obat</th>
              <th class="text-left font-medium px-4 py-2.5">Jenis</th>
              <th class="text-right font-medium px-4 py-2.5">Ubah</th>
              <th class="text-right font-medium px-4 py-2.5">Sebelum &rarr; Sesudah</th>
              <th class="text-left font-medium px-4 py-2.5">Catatan</th>
              <th class="text-left font-medium px-4 py-2.5">Oleh</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-border">
            <tr v-for="m in movements" :key="m.id" class="hover:bg-muted/30">
              <td class="px-4 py-2.5 whitespace-nowrap text-muted-foreground">{{ formatDateTime(m.created_at) }}</td>
              <td class="px-4 py-2.5 font-medium">{{ getMovementName(m) }}</td>
              <td class="px-4 py-2.5">
                <Badge variant="outline" class="text-[10px]">{{ m.movement_type }}</Badge>
              </td>
              <td
                class="px-4 py-2.5 text-right font-mono font-semibold whitespace-nowrap"
                :class="Number(m.qty_change) < 0 ? 'text-destructive' : Number(m.qty_change) > 0 ? 'text-emerald-600 dark:text-emerald-400' : ''"
              >
                {{ Number(m.qty_change) > 0 ? `+${m.qty_change}` : m.qty_change }} {{ getMovementUnit(m) }}
              </td>
              <td class="px-4 py-2.5 text-right font-mono whitespace-nowrap text-muted-foreground">
                {{ m.stock_before }} &rarr; <strong class="text-foreground">{{ m.stock_after }}</strong>
              </td>
              <td class="px-4 py-2.5 text-muted-foreground max-w-[240px] truncate">{{ m.reference_note || '-' }}</td>
              <td class="px-4 py-2.5 text-muted-foreground whitespace-nowrap">{{ m.created_by || 'staff' }}</td>
            </tr>
          </tbody>
        </table>
      </template>
    </CardContent>
  </Card>
</template>