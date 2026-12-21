<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { AlertTriangle, X } from 'lucide-vue-next'
import { Button } from '@/components/ui/button'
import type {
  BranchId,
  CommissionAdjustmentPayload,
  CommissionEmployeeLite,
  ImportParseResult,
  ImportPreviewRow,
} from '@/types/commission'

const props = defineProps<{
  result: ImportParseResult
  branchId: BranchId
  branchName: string
  month: string
  employees: CommissionEmployeeLite[]
  saving: boolean
  formatMoney: (val: number) => string
  formatRole: (role: string) => string
}>()

const emit = defineEmits<{
  close: []
  confirm: [payloads: CommissionAdjustmentPayload[]]
}>()

const valueMode = ref<'excel' | 'recalc'>('excel')
const localRows = ref<ImportPreviewRow[]>([])
const blockMapping = reactive<Record<string, string>>({})

watch(
  () => props.result,
  (res) => {
    valueMode.value = 'excel'
    localRows.value = res.rows.map((r) => ({ ...r }))
    Object.keys(blockMapping).forEach((k) => delete blockMapping[k])
    for (const bt of res.block_titles) {
      const sample = localRows.value.find((r) => r.block_title === bt)
      blockMapping[bt] = sample?.staff_id || ''
    }
  },
  { immediate: true }
)

const applyBlockMapping = (blockTitle: string, empId: string) => {
  blockMapping[blockTitle] = empId
  const emp = props.employees.find((e) => e.id === empId)
  for (const r of localRows.value) {
    if (r.block_title !== blockTitle) continue
    r.staff_id = emp?.id || null
    r.staff_label = emp?.name || blockTitle
  }
}

const setBlockSelected = (blockTitle: string, checked: boolean) => {
  for (const r of localRows.value) {
    if (r.block_title === blockTitle) r.selected = checked
  }
}

const blockSummary = computed(() => {
  const map = new Map<
    string,
    {
      title: string
      totalRows: number
      selectedRows: number
      totalAmount: number
      isPfHint: boolean
      anomalyCount: number
    }
  >()
  for (const r of localRows.value) {
    if (!map.has(r.block_title)) {
      map.set(r.block_title, {
        title: r.block_title,
        totalRows: 0,
        selectedRows: 0,
        totalAmount: 0,
        isPfHint: r.detected_branch_hint === 'pf',
        anomalyCount: 0,
      })
    }
    const b = map.get(r.block_title)!
    b.totalRows += 1
    if (r.anomaly) b.anomalyCount += 1
    if (r.selected) {
      b.selectedRows += 1
      b.totalAmount +=
        valueMode.value === 'recalc' && r.recalc_commission_amount !== null
          ? r.recalc_commission_amount
          : Number(r.commission_amount || 0)
    }
  }
  return Array.from(map.values())
})

const selectedImportRows = computed(() =>
  localRows.value.filter((r) => r.selected)
)

const selectedImportTotal = computed(() =>
  selectedImportRows.value.reduce((sum, r) => {
    const val =
      valueMode.value === 'recalc' && r.recalc_commission_amount !== null
        ? r.recalc_commission_amount
        : Number(r.commission_amount || 0)
    return sum + val
  }, 0)
)

const confirmImport = () => {
  const chosen = selectedImportRows.value
  if (chosen.length === 0) return

  const payloads: CommissionAdjustmentPayload[] = chosen.map((r) => {
    const useRecalc =
      valueMode.value === 'recalc' && r.recalc_commission_amount !== null
    const commVal = useRecalc
      ? r.recalc_commission_amount!
      : Number(r.commission_amount || 0)
    const rateVal = useRecalc ? r.excel_rate : r.commission_rate
    return {
      branch_id: props.branchId,
      period_month: r.period_month || props.month,
      period_label: r.period_label,
      entry_date: r.entry_date,
      source: r.source,
      category: r.category,
      staff_id: r.is_pool ? null : r.staff_id,
      staff_label: r.staff_label.trim(),
      is_pool: r.is_pool,
      item_count: r.item_count,
      sales_amount: r.sales_amount,
      commission_rate: rateVal,
      commission_amount: commVal,
      notes:
        useRecalc && r.commission_amount !== commVal
          ? `${r.notes || ''} [hitung ulang dari Rp ${r.excel_commission_amount}]`.trim()
          : r.notes,
      import_key: r.import_key,
    }
  })

  emit('confirm', payloads)
}
</script>

<template>
  <div
    class="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
    @click.self="emit('close')"
  >
    <div
      class="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-lg border border-border bg-background shadow-xl"
    >
      <div class="flex items-start justify-between border-b border-border p-4">
        <div>
          <h3 class="text-base font-semibold">
            Preview Import ke {{ branchName }} ({{ month }})
          </h3>
          <p class="text-xs text-muted-foreground mt-0.5">
            Sumber: <strong>{{ result.source_tag }}</strong> • Sheet:
            {{ result.sheet_name }} • Format:
            {{
              result.mode === 'horizontal_blocks'
                ? 'Multi-Blok Horizontal'
                : 'Tabel Standar'
            }}
          </p>
        </div>
        <button
          type="button"
          class="rounded p-1 text-muted-foreground hover:bg-muted"
          @click="emit('close')"
        >
          <X class="h-4 w-4" />
        </button>
      </div>

      <div class="overflow-y-auto p-4 space-y-4 text-xs">
        <div class="rounded-md border border-border p-3 space-y-2">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <p class="font-medium">Mapping Nama & Pilih Blok yang Diimpor</p>
            <div
              class="inline-flex rounded border border-border bg-muted/40 p-0.5 text-[11px]"
            >
              <button
                type="button"
                class="px-2 py-0.5 rounded"
                :class="
                  valueMode === 'excel'
                    ? 'bg-background font-medium shadow-sm'
                    : 'text-muted-foreground'
                "
                @click="valueMode = 'excel'"
              >
                Pakai Nilai File Excel
              </button>
              <button
                type="button"
                class="px-2 py-0.5 rounded"
                :class="
                  valueMode === 'recalc'
                    ? 'bg-background font-medium shadow-sm'
                    : 'text-muted-foreground'
                "
                @click="valueMode = 'recalc'"
              >
                Hitung Ulang (Harga × Diskon)
              </button>
            </div>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-2 gap-2">
            <div
              v-for="b in blockSummary"
              :key="b.title"
              class="flex flex-col gap-1.5 rounded border p-2.5"
              :class="
                b.isPfHint && branchId === 'alpha'
                  ? 'border-amber-500/50 bg-amber-500/5'
                  : 'border-border'
              "
            >
              <div class="flex items-center justify-between gap-2">
                <label class="flex items-center gap-2 font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    :checked="b.selectedRows > 0"
                    @change="
                      setBlockSelected(
                        b.title,
                        ($event.target as HTMLInputElement).checked
                      )
                    "
                  />
                  <span>{{ b.title }}</span>
                  <span
                    v-if="b.isPfHint"
                    class="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] text-amber-700 dark:text-amber-300"
                  >
                    PF
                  </span>
                </label>
                <span
                  class="text-right font-semibold text-emerald-600 dark:text-emerald-400"
                >
                  {{ b.selectedRows }}/{{ b.totalRows }} •
                  {{ formatMoney(b.totalAmount) }}
                </span>
              </div>
              <div class="flex items-center gap-2">
                <span class="text-[11px] text-muted-foreground">
                  Simpan sebagai:
                </span>
                <select
                  :value="blockMapping[b.title] || ''"
                  class="flex-1 h-7 rounded border border-input bg-background px-2 text-[11px]"
                  @change="
                    applyBlockMapping(
                      b.title,
                      ($event.target as HTMLSelectElement).value
                    )
                  "
                >
                  <option value="">Biarkan nama asli ("{{ b.title }}")</option>
                  <option v-for="emp in employees" :key="emp.id" :value="emp.id">
                    {{ emp.name }} ({{ formatRole(emp.role) }})
                  </option>
                </select>
              </div>
            </div>
          </div>
        </div>

        <div
          v-if="result.skipped.length > 0"
          class="rounded-md border border-border bg-muted/30 px-3 py-2 text-[11px] text-muted-foreground"
        >
          {{ result.skipped.length }} baris otomatis dilewati (tanggal tanpa
          harga / baris POS):
          {{
            result.skipped.map((s) => `${s.block_title} R${s.row_num}`).join(', ')
          }}
        </div>

        <div class="overflow-x-auto rounded-md border border-border">
          <table class="w-full text-[11px]">
            <thead class="bg-muted/50 text-muted-foreground">
              <tr>
                <th class="px-2 py-1.5 text-center w-8">✓</th>
                <th class="px-2 py-1.5 text-left">Blok → Staf</th>
                <th class="px-2 py-1.5 text-left">Tanggal</th>
                <th class="px-2 py-1.5 text-right">Harga/Omzet</th>
                <th class="px-2 py-1.5 text-right">Rate</th>
                <th class="px-2 py-1.5 text-right">Komisi (Edit)</th>
                <th class="px-2 py-1.5 text-left">Catatan / Anomali</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-border">
              <tr
                v-for="r in localRows"
                :key="r.uid"
                :class="
                  r.anomaly ? 'bg-amber-500/10' : r.selected ? '' : 'opacity-50'
                "
              >
                <td class="px-2 py-1 text-center">
                  <input v-model="r.selected" type="checkbox" />
                </td>
                <td class="px-2 py-1 whitespace-nowrap">
                  <span class="text-muted-foreground">{{ r.block_title }}</span>
                  <span v-if="r.staff_label !== r.block_title">
                    → <strong>{{ r.staff_label }}</strong>
                  </span>
                </td>
                <td class="px-2 py-1 whitespace-nowrap">
                  {{ r.entry_date || '-' }}
                </td>
                <td class="px-2 py-1 text-right whitespace-nowrap">
                  {{ r.sales_amount !== null ? formatMoney(r.sales_amount) : '-' }}
                </td>
                <td class="px-2 py-1 text-right whitespace-nowrap">
                  {{
                    (valueMode === 'recalc' ? r.excel_rate : r.commission_rate) !==
                    null
                      ? `${valueMode === 'recalc' ? r.excel_rate : r.commission_rate}%`
                      : '-'
                  }}
                </td>
                <td class="px-2 py-1 text-right whitespace-nowrap">
                  <input
                    v-if="valueMode === 'excel'"
                    v-model.number="r.commission_amount"
                    type="number"
                    class="w-24 h-6 rounded border border-input bg-background px-1.5 text-right text-[11px]"
                  />
                  <span v-else class="font-medium">
                    {{
                      formatMoney(
                        r.recalc_commission_amount ?? r.commission_amount
                      )
                    }}
                  </span>
                </td>
                <td class="px-2 py-1">
                  <span
                    v-if="r.anomaly"
                    class="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300"
                  >
                    <AlertTriangle class="h-3 w-3 shrink-0" /> {{ r.anomaly }}
                  </span>
                  <span v-else class="text-muted-foreground">-</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div
        class="flex flex-wrap items-center justify-between gap-2 border-t border-border p-4"
      >
        <div class="text-xs">
          Terpilih: <strong>{{ selectedImportRows.length }} baris</strong> •
          Total:
          <strong class="text-emerald-600 dark:text-emerald-400">
            {{ formatMoney(selectedImportTotal) }}
          </strong>
        </div>
        <div class="flex items-center gap-2">
          <Button size="sm" variant="outline" @click="emit('close')">
            Batal
          </Button>
          <Button
            :disabled="selectedImportRows.length === 0 || saving"
            size="sm"
            @click="confirmImport"
          >
            {{
              saving
                ? 'Mengimpor...'
                : `Simpan ${selectedImportRows.length} Baris`
            }}
          </Button>
        </div>
      </div>
    </div>
  </div>
</template>