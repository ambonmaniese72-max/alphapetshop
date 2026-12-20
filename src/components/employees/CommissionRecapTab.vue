<script setup lang="ts">
import { computed, onMounted, reactive, ref, toRef, watch } from 'vue'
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
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Download,
  FileSpreadsheet,
  Pencil,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-vue-next'
import {
  BRANCH_OPTIONS,
  CATEGORY_OPTIONS,
  type BranchId,
  type CommissionCategory,
  type CommissionDetail,
  type CommissionEmployeeLite,
  type ImportParseResult,
} from '@/types/commission'
import { useCommissionRecap } from '@/composables/useCommissionRecap'
import { parseCommissionFile } from '@/utils/commissionExcel'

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

const activeBranchId = ref<BranchId>('alpha')
const expandedStaffId = ref<string | null>(null)
const fileInputRef = ref<HTMLInputElement | null>(null)

const {
  rows,
  loading,
  saving,
  errorMsg,
  noticeMsg,
  currentBranchName,
  availableSources,
  totalItems,
  totalSales,
  totalPosCommission,
  totalAdjCommission,
  totalCommission,
  fetchRecap,
  createAdjustment,
  updateAdjustment,
  deleteAdjustment,
  deleteBySource,
  importAdjustments,
  exportCsv,
  exportExcel,
} = useCommissionRecap({
  branchId: activeBranchId,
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

watch([() => props.month, activeBranchId], () => {
  expandedStaffId.value = null
  fetchRecap()
})

onMounted(fetchRecap);
defineExpose({ refresh: fetchRecap })

// === MODAL CRUD MANUAL ===
const showFormModal = ref(false)
const editingId = ref<string | null>(null)
const form = reactive({
  staff_id: '',
  staff_label: '',
  is_pool: false,
  entry_date: '',
  period_month: '',
  period_label: '',
  category: 'grooming' as CommissionCategory,
  item_count: 1,
  sales_amount: '' as string | number,
  commission_rate: '' as string | number,
  commission_amount: 0 as string | number,
  notes: '',
})

const openCreateModal = () => {
  editingId.value = null
  form.staff_id = ''
  form.staff_label = ''
  form.is_pool = false
  form.entry_date = new Date().toISOString().slice(0, 10)
  form.period_month = props.month
  form.period_label = ''
  form.category = 'grooming'
  form.item_count = 1
  form.sales_amount = ''
  form.commission_rate = 5
  form.commission_amount = 0
  form.notes = ''
  showFormModal.value = true
}

const openEditModal = (staffName: string, staffId: string, d: CommissionDetail) => {
  if (!d.id) return
  editingId.value = d.id
  const matchedEmp = props.employees.find((e) => e.id === staffId)
  form.staff_id = d.is_pool ? '' : matchedEmp?.id || ''
  form.staff_label = staffName
  form.is_pool = d.is_pool
  form.entry_date = d.entry_date || ''
  form.period_month = props.month
  form.period_label = d.period_label || ''
  form.category = (CATEGORY_OPTIONS.some((c) => c.value === d.category)
    ? d.category
    : 'lainnya') as CommissionCategory
  form.item_count = d.item_count
  form.sales_amount = d.subtotal ?? ''
  form.commission_rate = d.commission_rate ?? ''
  form.commission_amount = d.commission_amount
  form.notes = d.notes || ''
  showFormModal.value = true
}

const onFormEmployeePick = () => {
  if (!form.staff_id) return
  const emp = props.employees.find((e) => e.id === form.staff_id)
  if (emp) {
    form.staff_label = emp.name
    form.is_pool = false
  }
}

const calcFromRate = () => {
  const s = Number(form.sales_amount)
  const r = Number(form.commission_rate)
  if (Number.isFinite(s) && s > 0 && Number.isFinite(r) && r >= 0) {
    form.commission_amount = Math.round((s * r) / 100)
  }
}

const submitForm = async () => {
  const label = form.staff_label.trim()
  if (!label) {
    window.alert('Nama staf / akun pool wajib diisi.')
    return
  }
  const salesVal = form.sales_amount === '' ? null : Number(form.sales_amount)
  const rateVal = form.commission_rate === '' ? null : Number(form.commission_rate)
  const commVal = Number(form.commission_amount) || 0
  const itemVal = Math.max(1, Math.round(Number(form.item_count) || 1))

  const basePayload = {
    branch_id: activeBranchId.value,
    period_month: /^\d{4}-\d{2}$/.test(form.period_month) ? form.period_month : props.month,
    period_label: form.period_label.trim() || null,
    entry_date: form.entry_date || null,
    source: 'manual',
    category: form.category,
    staff_id: form.is_pool ? null : form.staff_id || null,
    staff_label: label,
    is_pool: form.is_pool,
    item_count: itemVal,
    sales_amount: salesVal !== null && Number.isFinite(salesVal) ? salesVal : null,
    commission_rate: rateVal !== null && Number.isFinite(rateVal) ? rateVal : null,
    commission_amount: commVal,
    notes: form.notes.trim() || null,
  }

  if (editingId.value) {
    await updateAdjustment(editingId.value, basePayload)
  } else {
    await createAdjustment({ ...basePayload, import_key: null })
  }
  showFormModal.value = false
}

const onDeleteDetail = async (staffName: string, d: CommissionDetail) => {
  if (!d.id) return
  if (
    !window.confirm(
      `Hapus baris komisi "${staffName}" senilai ${props.formatMoney(d.commission_amount)} (${d.description})?`
    )
  ) {
    return
  }
  await deleteAdjustment(d.id)
}

const onDeleteBatch = async (code: string, label: string, count: number) => {
  if (
    !window.confirm(
      `Hapus SEMUA ${count} baris sumber "${label}" di ${currentBranchName.value} bulan ${props.month}?`
    )
  ) {
    return
  }
  await deleteBySource(code)
}

// === MODAL IMPORT EXCEL / CSV ===
const showImportModal = ref(false)
const parsingFile = ref(false)
const parseError = ref('')
const importResult = ref<ImportParseResult | null>(null)
const valueMode = ref<'excel' | 'recalc'>('excel')
const blockMapping = reactive<Record<string, string>>({})

const triggerFilePick = () => {
  parseError.value = ''
  fileInputRef.value?.click()
}

const onFileSelected = async (ev: Event) => {
  const input = ev.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return

  parsingFile.value = true
  parseError.value = ''
  try {
    const parsed = await parseCommissionFile(file, {
      branchId: activeBranchId.value,
      periodMonth: props.month,
      employees: props.employees,
    })
    importResult.value = parsed
    valueMode.value = 'excel'
    Object.keys(blockMapping).forEach((k) => delete blockMapping[k])
    for (const bt of parsed.block_titles) {
      const sample = parsed.rows.find((r) => r.block_title === bt)
      blockMapping[bt] = sample?.staff_id || ''
    }
    showImportModal.value = true
  } catch (err: any) {
    parseError.value = err?.message || 'Gagal membaca file Excel/CSV.'
    window.alert(parseError.value)
  } finally {
    parsingFile.value = false
  }
}

const applyBlockMapping = (blockTitle: string, empId: string) => {
  blockMapping[blockTitle] = empId
  if (!importResult.value) return
  const emp = props.employees.find((e) => e.id === empId)
  for (const r of importResult.value.rows) {
    if (r.block_title !== blockTitle) continue
    r.staff_id = emp?.id || null
    r.staff_label = emp?.name || blockTitle
  }
}

const setBlockSelected = (blockTitle: string, checked: boolean) => {
  if (!importResult.value) return
  for (const r of importResult.value.rows) {
    if (r.block_title === blockTitle) r.selected = checked
  }
}

const blockSummary = computed(() => {
  if (!importResult.value) return []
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
  for (const r of importResult.value.rows) {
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
  (importResult.value?.rows ?? []).filter((r) => r.selected)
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

const confirmImport = async () => {
  const chosen = selectedImportRows.value
  if (chosen.length === 0) return

  const payloads = chosen.map((r) => {
    const useRecalc = valueMode.value === 'recalc' && r.recalc_commission_amount !== null
    const commVal = useRecalc ? r.recalc_commission_amount! : Number(r.commission_amount || 0)
    const rateVal = useRecalc ? r.excel_rate : r.commission_rate
    return {
      branch_id: activeBranchId.value,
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
      notes: useRecalc && r.commission_amount !== commVal
        ? `${r.notes || ''} [hitung ulang dari Rp ${r.excel_commission_amount}]`.trim()
        : r.notes,
      import_key: r.import_key,
    }
  })

  await importAdjustments(payloads)
  showImportModal.value = false
  importResult.value = null
}
</script>

<template>
  <div class="space-y-4">
    <input
      ref="fileInputRef"
      type="file"
      accept=".xlsx,.xls,.csv"
      class="hidden"
      @change="onFileSelected"
    />

    <!-- Pemilih outlet terisolasi (tanpa mode gabungan Semua Outlet) -->
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="inline-flex rounded-lg border border-border bg-muted/40 p-0.5">
        <button
          v-for="b in BRANCH_OPTIONS"
          :key="b.id"
          type="button"
          class="px-3 py-1.5 text-xs font-medium rounded-md transition-colors"
          :class="
            activeBranchId === b.id
              ? 'bg-background text-foreground shadow-sm'
              : 'text-muted-foreground hover:text-foreground'
          "
          @click="activeBranchId = b.id"
        >
          {{ b.name }}
        </button>
      </div>
      <p class="text-[11px] text-muted-foreground">
        Data tampil khusus <strong>{{ currentBranchName }}</strong> (terisolasi per outlet).
      </p>
    </div>

    <div
      v-if="errorMsg"
      class="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
    >
      {{ errorMsg }}
    </div>
    <div
      v-if="noticeMsg"
      class="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300"
    >
      {{ noticeMsg }}
    </div>

    <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
      <Card>
        <CardContent class="pt-4">
          <p class="text-xs text-muted-foreground">Total Item Komisi</p>
          <p class="text-xl font-semibold mt-0.5">{{ totalItems }} item</p>
          <p class="text-[11px] text-muted-foreground mt-0.5">
            Outlet: {{ currentBranchName }}
          </p>
        </CardContent>
      </Card>
      <Card>
        <CardContent class="pt-4">
          <p class="text-xs text-muted-foreground">Omzet Tercatat (POS + Excel)</p>
          <p class="text-xl font-semibold mt-0.5">{{ formatMoney(totalSales) }}</p>
          <p class="text-[11px] text-muted-foreground mt-0.5">
            Tidak mengubah tabel invoices / Keuangan
          </p>
        </CardContent>
      </Card>
      <Card>
        <CardContent class="pt-4">
          <p class="text-xs text-muted-foreground">Total Komisi {{ currentBranchName }}</p>
          <p class="text-xl font-semibold mt-0.5 text-emerald-600 dark:text-emerald-400">
            {{ formatMoney(totalCommission) }}
          </p>
          <p class="text-[11px] text-muted-foreground mt-0.5">
            POS: {{ formatMoney(totalPosCommission) }} • Manual/Import: {{ formatMoney(totalAdjCommission) }}
          </p>
        </CardContent>
      </Card>
    </div>

    <Card>
      <CardHeader class="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2 pb-2">
        <div>
          <CardTitle class="text-base">Rekap Komisi — {{ currentBranchName }}</CardTitle>
          <p class="text-xs text-muted-foreground mt-0.5">
            Kelola komisi manual, import Excel/CSV (multi-blok maupun tabel standar), dan export laporan.
          </p>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <Input :model-value="month" @update:model-value="onMonthUpdate" class="w-36 h-8 text-xs" type="month"/>
          <Button @click="openCreateModal" class="gap-1.5 h-8 text-xs" size="sm">
            <Plus class="h-3.5 w-3.5"/> Tambah
          </Button>
          <Button :disabled="parsingFile" @click="triggerFilePick" class="gap-1.5 h-8 text-xs" size="sm" variant="outline">
            <Upload class="h-3.5 w-3.5"/> {{ parsingFile ? 'Membaca...' : 'Import Excel/CSV' }}
          </Button>
          <Button :disabled="rows.length === 0" @click="exportExcel" class="gap-1.5 h-8 text-xs" size="sm" variant="outline">
            <FileSpreadsheet class="h-3.5 w-3.5"/> XLSX
          </Button>
          <Button :disabled="rows.length === 0" @click="exportCsv" class="gap-1.5 h-8 text-xs" size="sm" variant="outline">
            <Download class="h-3.5 w-3.5"/> CSV
          </Button>
        </div>
      </CardHeader>

      <!-- Chip batch sumber agar mudah hapus 1 batch import/migrasi -->
      <div v-if="availableSources.length > 0" class="px-6 pb-3 flex flex-wrap gap-1.5">
        <span
          v-for="src in availableSources"
          :key="src.code"
          class="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/40 px-2.5 py-0.5 text-[11px]"
        >
          <span>{{ src.label }}</span>
          <span class="text-muted-foreground">({{ src.count }} baris • {{ formatMoney(src.total) }})</span>
          <button
            type="button"
            class="text-destructive/80 hover:text-destructive"
            :title="`Hapus semua baris sumber ${src.label}`"
            :disabled="saving"
            @click="onDeleteBatch(src.code, src.label, src.count)"
          >
            <X class="h-3 w-3"/>
          </button>
        </span>
      </div>

      <CardContent class="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead class="w-8"></TableHead>
              <TableHead>Nama Staf</TableHead>
              <TableHead class="text-right">Item</TableHead>
              <TableHead class="text-right">Omzet</TableHead>
              <TableHead class="text-right">POS</TableHead>
              <TableHead class="text-right">Manual/Import</TableHead>
              <TableHead class="text-right">Total Komisi</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow v-if="loading">
              <TableCell class="text-center py-8 text-sm text-muted-foreground" colspan="7">
                Memuat rekap komisi...
              </TableCell>
            </TableRow>

            <template v-else-if="rows.length > 0">
              <template v-for="c in rows" :key="c.staff_id">
                <TableRow @click="toggleExpand(c.staff_id)" class="cursor-pointer hover:bg-muted/40">
                  <TableCell class="pr-0">
                    <ChevronUp class="h-4 w-4 text-muted-foreground" v-if="expandedStaffId === c.staff_id"/>
                    <ChevronDown class="h-4 w-4 text-muted-foreground" v-else/>
                  </TableCell>
                  <TableCell class="font-medium">
                    {{ c.staff_name }}
                    <span
                      v-if="c.is_pool"
                      class="ml-1.5 inline-flex rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-300"
                    >
                      Pool
                    </span>
                    <span
                      v-else-if="c.staff_role"
                      class="ml-1.5 text-[11px] font-normal text-muted-foreground"
                    >
                      ({{ formatRole(c.staff_role) }})
                    </span>
                  </TableCell>
                  <TableCell class="text-right">{{ c.total_count }}</TableCell>
                  <TableCell class="text-right whitespace-nowrap">
                    {{ c.total_sales > 0 ? formatMoney(c.total_sales) : '-' }}
                  </TableCell>
                  <TableCell class="text-right whitespace-nowrap">
                    {{ c.pos_commission > 0 ? formatMoney(c.pos_commission) : '-' }}
                  </TableCell>
                  <TableCell class="text-right whitespace-nowrap">
                    {{ c.adj_commission > 0 ? formatMoney(c.adj_commission) : '-' }}
                  </TableCell>
                  <TableCell class="text-right font-semibold whitespace-nowrap text-emerald-600 dark:text-emerald-400">
                    {{ formatMoney(c.total_commission) }}
                  </TableCell>
                </TableRow>

                <TableRow class="bg-muted/20" v-if="expandedStaffId === c.staff_id">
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
                                    : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                "
                              >
                                {{ d.source_label }}
                              </span>
                            </td>
                            <td class="px-3 py-1.5 whitespace-nowrap">
                              {{
                                d.source === 'pos'
                                  ? formatDateTime(d.paid_at)
                                  : d.entry_date || d.period_label || month
                              }}
                            </td>
                            <td class="px-3 py-1.5 capitalize whitespace-nowrap">{{ d.category }}</td>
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
                                  @click.stop="openEditModal(c.staff_name, c.staff_id, d)"
                                >
                                  <Pencil class="h-3.5 w-3.5"/>
                                </button>
                                <button
                                  type="button"
                                  class="rounded p-1 text-destructive/80 hover:bg-destructive/10 hover:text-destructive"
                                  title="Hapus"
                                  @click.stop="onDeleteDetail(c.staff_name, d)"
                                >
                                  <Trash2 class="h-3.5 w-3.5"/>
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
            </template>

            <TableRow v-else>
              <TableCell class="text-center py-8 text-sm text-muted-foreground" colspan="7">
                Belum ada data komisi untuk <strong>{{ currentBranchName }}</strong> pada {{ month }}.
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </CardContent>
    </Card>

    <!-- MODAL TAMBAH / EDIT KOMISI MANUAL -->
    <div
      v-if="showFormModal"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      @click.self="showFormModal = false"
    >
      <div class="w-full max-w-lg rounded-lg border border-border bg-background p-5 shadow-xl space-y-4">
        <div class="flex items-center justify-between">
          <div>
            <h3 class="text-base font-semibold">
              {{ editingId ? 'Edit Baris Komisi' : 'Tambah Komisi Manual' }}
            </h3>
            <p class="text-xs text-muted-foreground">Outlet: {{ currentBranchName }}</p>
          </div>
          <button
            type="button"
            class="rounded p-1 text-muted-foreground hover:bg-muted"
            @click="showFormModal = false"
          >
            <X class="h-4 w-4"/>
          </button>
        </div>

        <form class="space-y-3" @submit.prevent="submitForm">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label class="space-y-1 text-xs">
              <span class="font-medium">Pilih Karyawan</span>
              <select
                v-model="form.staff_id"
                class="w-full h-9 rounded-md border border-input bg-background px-2.5 text-xs"
                :disabled="form.is_pool"
                @change="onFormEmployeePick"
              >
                <option value="">-- Input manual / luar daftar --</option>
                <option v-for="emp in employees" :key="emp.id" :value="emp.id">
                  {{ emp.name }} ({{ formatRole(emp.role) }})
                </option>
              </select>
            </label>
            <label class="space-y-1 text-xs">
              <span class="font-medium">Nama Tercatat *</span>
              <Input class="h-9 text-xs" placeholder="Contoh: Galih" required v-model="form.staff_label"/>
            </label>
          </div>

          <label class="flex items-center gap-2 text-xs">
            <input v-model="form.is_pool" type="checkbox" class="rounded border-input" />
            <span>Tandai sebagai akun pool (bukan staf perorangan)</span>
          </label>

          <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label class="space-y-1 text-xs">
              <span class="font-medium">Bulan Rekap</span>
              <Input class="h-9 text-xs" required type="month" v-model="form.period_month"/>
            </label>
            <label class="space-y-1 text-xs">
              <span class="font-medium">Tanggal Item</span>
              <Input class="h-9 text-xs" type="date" v-model="form.entry_date"/>
            </label>
            <label class="space-y-1 text-xs">
              <span class="font-medium">Kategori</span>
              <select
                v-model="form.category"
                class="w-full h-9 rounded-md border border-input bg-background px-2.5 text-xs"
              >
                <option v-for="cat in CATEGORY_OPTIONS" :key="cat.value" :value="cat.value">
                  {{ cat.label }}
                </option>
              </select>
            </label>
          </div>

          <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <label class="space-y-1 text-xs">
              <span class="font-medium">Jumlah Item</span>
              <Input class="h-9 text-xs" min="1" type="number" v-model.number="form.item_count"/>
            </label>
            <label class="space-y-1 text-xs">
              <span class="font-medium">Omzet (Rp)</span>
              <Input @input="calcFromRate" class="h-9 text-xs" min="0" placeholder="opsional" type="number" v-model="form.sales_amount"/>
            </label>
            <label class="space-y-1 text-xs">
              <span class="font-medium">Rate (%)</span>
              <Input @input="calcFromRate" class="h-9 text-xs" min="0" placeholder="5" step="0.01" type="number" v-model="form.commission_rate"/>
            </label>
            <label class="space-y-1 text-xs">
              <span class="font-medium">Komisi (Rp) *</span>
              <Input class="h-9 text-xs font-semibold" min="0" required type="number" v-model.number="form.commission_amount"/>
            </label>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label class="space-y-1 text-xs">
              <span class="font-medium">Label Periode (opsional)</span>
              <Input class="h-9 text-xs" placeholder="20 Nov - 20 Des 2026" v-model="form.period_label"/>
            </label>
            <label class="space-y-1 text-xs">
              <span class="font-medium">Keterangan</span>
              <Input class="h-9 text-xs" placeholder="Catatan transaksi / koreksi" v-model="form.notes"/>
            </label>
          </div>

          <div class="flex justify-end gap-2 pt-2">
            <Button @click="showFormModal = false" size="sm" type="button" variant="outline">
              Batal
            </Button>
            <Button :disabled="saving" size="sm" type="submit">
              {{ saving ? 'Menyimpan...' : editingId ? 'Simpan Perubahan' : 'Tambah Komisi' }}
            </Button>
          </div>
        </form>
      </div>
    </div>

    <!-- MODAL PREVIEW IMPORT EXCEL / CSV -->
    <div
      v-if="showImportModal && importResult"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      @click.self="showImportModal = false"
    >
      <div class="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-lg border border-border bg-background shadow-xl">
        <div class="flex items-start justify-between border-b border-border p-4">
          <div>
            <h3 class="text-base font-semibold">
              Preview Import ke {{ currentBranchName }} ({{ month }})
            </h3>
            <p class="text-xs text-muted-foreground mt-0.5">
              Sumber: <strong>{{ importResult.source_tag }}</strong> • Sheet: {{ importResult.sheet_name }} •
              Format: {{ importResult.mode === 'horizontal_blocks' ? 'Multi-Blok Horizontal' : 'Tabel Standar' }}
            </p>
          </div>
          <button
            type="button"
            class="rounded p-1 text-muted-foreground hover:bg-muted"
            @click="showImportModal = false"
          >
            <X class="h-4 w-4"/>
          </button>
        </div>

        <div class="overflow-y-auto p-4 space-y-4 text-xs">
          <!-- Mapping & pilih blok -->
          <div class="rounded-md border border-border p-3 space-y-2">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <p class="font-medium">Mapping Nama & Pilih Blok yang Diimpor</p>
              <div class="inline-flex rounded border border-border bg-muted/40 p-0.5 text-[11px]">
                <button
                  type="button"
                  class="px-2 py-0.5 rounded"
                  :class="valueMode === 'excel' ? 'bg-background font-medium shadow-sm' : 'text-muted-foreground'"
                  @click="valueMode = 'excel'"
                >
                  Pakai Nilai File Excel
                </button>
                <button
                  type="button"
                  class="px-2 py-0.5 rounded"
                  :class="valueMode === 'recalc' ? 'bg-background font-medium shadow-sm' : 'text-muted-foreground'"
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
                :class="b.isPfHint && activeBranchId === 'alpha' ? 'border-amber-500/50 bg-amber-500/5' : 'border-border'"
              >
                <div class="flex items-center justify-between gap-2">
                  <label class="flex items-center gap-2 font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      :checked="b.selectedRows > 0"
                      @change="setBlockSelected(b.title, ($event.target as HTMLInputElement).checked)"
                    />
                    <span>{{ b.title }}</span>
                    <span
                      v-if="b.isPfHint"
                      class="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] text-amber-700 dark:text-amber-300"
                    >
                      PF
                    </span>
                  </label>
                  <span class="text-right font-semibold text-emerald-600 dark:text-emerald-400">
                    {{ b.selectedRows }}/{{ b.totalRows }} • {{ formatMoney(b.totalAmount) }}
                  </span>
                </div>
                <div class="flex items-center gap-2">
                  <span class="text-[11px] text-muted-foreground">Simpan sebagai:</span>
                  <select
                    :value="blockMapping[b.title] || ''"
                    class="flex-1 h-7 rounded border border-input bg-background px-2 text-[11px]"
                    @change="applyBlockMapping(b.title, ($event.target as HTMLSelectElement).value)"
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
            v-if="importResult.skipped.length > 0"
            class="rounded-md border border-border bg-muted/30 px-3 py-2 text-[11px] text-muted-foreground"
          >
            {{ importResult.skipped.length }} baris otomatis dilewati (tanggal tanpa harga / baris POS):
            {{ importResult.skipped.map((s) => `${s.block_title} R${s.row_num}`).join(', ') }}
          </div>

          <!-- Tabel preview -->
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
                  v-for="r in importResult.rows"
                  :key="r.uid"
                  :class="r.anomaly ? 'bg-amber-500/10' : r.selected ? '' : 'opacity-50'"
                >
                  <td class="px-2 py-1 text-center">
                    <input v-model="r.selected" type="checkbox" />
                  </td>
                  <td class="px-2 py-1 whitespace-nowrap">
                    <span class="text-muted-foreground">{{ r.block_title }}</span>
                    <span v-if="r.staff_label !== r.block_title"> → <strong>{{ r.staff_label }}</strong></span>
                  </td>
                  <td class="px-2 py-1 whitespace-nowrap">{{ r.entry_date || '-' }}</td>
                  <td class="px-2 py-1 text-right whitespace-nowrap">
                    {{ r.sales_amount !== null ? formatMoney(r.sales_amount) : '-' }}
                  </td>
                  <td class="px-2 py-1 text-right whitespace-nowrap">
                    {{
                      (valueMode === 'recalc' ? r.excel_rate : r.commission_rate) !== null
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
                      {{ formatMoney(r.recalc_commission_amount ?? r.commission_amount) }}
                    </span>
                  </td>
                  <td class="px-2 py-1">
                    <span
                      v-if="r.anomaly"
                      class="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300"
                    >
                      <AlertTriangle class="h-3 w-3 shrink-0"/> {{ r.anomaly }}
                    </span>
                    <span v-else class="text-muted-foreground">-</span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-2 border-t border-border p-4">
          <div class="text-xs">
            Terpilih: <strong>{{ selectedImportRows.length }} baris</strong> • Total:
            <strong class="text-emerald-600 dark:text-emerald-400">
              {{ formatMoney(selectedImportTotal) }}
            </strong>
          </div>
          <div class="flex items-center gap-2">
            <Button @click="showImportModal = false" size="sm" variant="outline">Batal</Button>
            <Button :disabled="selectedImportRows.length === 0 || saving" @click="confirmImport" size="sm">
              {{ saving ? 'Mengimpor...' : `Simpan ${selectedImportRows.length} Baris` }}
            </Button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>