<script setup lang="ts">
import { onMounted, ref, toRef, watch } from 'vue'
import {
  ChevronDown,
  ChevronUp,
  Download,
  FileSpreadsheet,
  Pencil,
  Plus,
  Settings,
  Trash2,
  Upload,
  X,
} from 'lucide-vue-next'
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
import CommissionFormModal from './CommissionFormModal.vue'
import CommissionCategoryModal from './CommissionCategoryModal.vue'
import CommissionImportModal from './CommissionImportModal.vue'
import { useActiveBranch } from '@/composables/useActiveBranch'
import { useCommissionRecap } from '@/composables/useCommissionRecap'
import { parseCommissionFile } from '@/utils/commissionExcel'
import type {
  CommissionAdjustmentPayload,
  CommissionDetail,
  CommissionEmployeeLite,
  ImportParseResult,
} from '@/types/commission'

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

const { activeBranchId } = useActiveBranch()
const expandedStaffId = ref<string | null>(null)
const fileInputRef = ref<HTMLInputElement | null>(null)

const {
  rows,
  categories,
  categoryTableReady,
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
  getCategoryLabel,
  getCategoryDefaultRate,
  saveCategory,
  deleteCategory,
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

const showFormModal = ref(false)
const editingDetail = ref<CommissionDetail | null>(null)
const editingStaffId = ref('')
const editingStaffName = ref('')

const showCategoryModal = ref(false)

const showImportModal = ref(false)
const parsingFile = ref(false)
const importResult = ref<ImportParseResult | null>(null)

const toggleExpand = (sid: string) => {
  expandedStaffId.value = expandedStaffId.value === sid ? null : sid
}

const onMonthUpdate = (val: string | number) => {
  const next = String(val || '').trim()
  if (/^\d{4}-\d{2}$/.test(next) && next !== props.month) {
    emit('update:month', next)
  }
}

const openCreateModal = () => {
  editingDetail.value = null
  editingStaffId.value = ''
  editingStaffName.value = ''
  showFormModal.value = true
}

const openEditModal = (
  staffName: string,
  staffId: string,
  d: CommissionDetail
) => {
  if (!d.id) return
  editingDetail.value = d
  editingStaffId.value = staffId
  editingStaffName.value = staffName
  showFormModal.value = true
}

const handleSaveAdjustment = async (data: {
  id: string | null
  payload: Omit<CommissionAdjustmentPayload, 'import_key'>
}) => {
  try {
    if (data.id) {
      await updateAdjustment(data.id, data.payload)
    } else {
      await createAdjustment({ ...data.payload, import_key: null })
    }
    showFormModal.value = false
  } catch {
    // errorMsg sudah ditampilkan oleh composable
  }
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
  try {
    await deleteAdjustment(d.id)
  } catch {
    // errorMsg sudah ditampilkan oleh composable
  }
}

const onDeleteBatch = async (code: string, label: string, count: number) => {
  if (
    !window.confirm(
      `Hapus SEMUA ${count} baris sumber "${label}" di ${currentBranchName.value} bulan ${props.month}?`
    )
  ) {
    return
  }
  try {
    await deleteBySource(code)
  } catch {
    // errorMsg sudah ditampilkan oleh composable
  }
}

const triggerFilePick = () => {
  fileInputRef.value?.click()
}

const onFileSelected = async (ev: Event) => {
  const input = ev.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return

  parsingFile.value = true
  try {
    importResult.value = await parseCommissionFile(file, {
      branchId: activeBranchId.value,
      periodMonth: props.month,
      employees: props.employees,
    })
    showImportModal.value = true
  } catch (err: any) {
    window.alert(err?.message || 'Gagal membaca file Excel/CSV.')
  } finally {
    parsingFile.value = false
  }
}

const closeImportModal = () => {
  showImportModal.value = false
  importResult.value = null
}

const handleConfirmImport = async (payloads: CommissionAdjustmentPayload[]) => {
  try {
    await importAdjustments(payloads)
    closeImportModal()
  } catch {
    // errorMsg sudah ditampilkan oleh composable
  }
}

watch([() => props.month, activeBranchId], () => {
  expandedStaffId.value = null
  fetchRecap()
})

watch(activeBranchId, () => {
  showFormModal.value = false
  showCategoryModal.value = false
  closeImportModal()
})

onMounted(fetchRecap)
defineExpose({ refresh: fetchRecap })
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

    <div
      class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2"
    >
      <p class="text-xs text-muted-foreground">
        Outlet aktif: <strong class="text-foreground">{{ currentBranchName }}</strong>
        — data terisolasi per outlet (ganti outlet lewat sidebar kiri / header atas).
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
          <p class="text-xs text-muted-foreground">
            Total Komisi {{ currentBranchName }}
          </p>
          <p class="text-xl font-semibold mt-0.5 text-emerald-600 dark:text-emerald-400">
            {{ formatMoney(totalCommission) }}
          </p>
          <p class="text-[11px] text-muted-foreground mt-0.5">
            POS: {{ formatMoney(totalPosCommission) }} • Manual/Import:
            {{ formatMoney(totalAdjCommission) }}
          </p>
        </CardContent>
      </Card>
    </div>

    <Card>
      <CardHeader
        class="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2 pb-2"
      >
        <div>
          <CardTitle class="text-base">
            Rekap Komisi — {{ currentBranchName }}
          </CardTitle>
          <p class="text-xs text-muted-foreground mt-0.5">
            Kelola komisi manual, kategori custom, kalkulator jarak ongkir,
            import Excel/CSV, dan export.
          </p>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <Input
            :model-value="month"
            class="w-36 h-8 text-xs"
            type="month"
            @update:model-value="onMonthUpdate"
          />
          <Button
            class="gap-1.5 h-8 text-xs"
            size="sm"
            variant="outline"
            @click="showCategoryModal = true"
          >
            <Settings class="h-3.5 w-3.5" /> Kategori
          </Button>
          <Button class="gap-1.5 h-8 text-xs" size="sm" @click="openCreateModal">
            <Plus class="h-3.5 w-3.5" /> Tambah
          </Button>
          <Button
            :disabled="parsingFile"
            class="gap-1.5 h-8 text-xs"
            size="sm"
            variant="outline"
            @click="triggerFilePick"
          >
            <Upload class="h-3.5 w-3.5" />
            {{ parsingFile ? 'Membaca...' : 'Import Excel/CSV' }}
          </Button>
          <Button
            :disabled="rows.length === 0"
            class="gap-1.5 h-8 text-xs"
            size="sm"
            variant="outline"
            @click="exportExcel"
          >
            <FileSpreadsheet class="h-3.5 w-3.5" /> XLSX
          </Button>
          <Button
            :disabled="rows.length === 0"
            class="gap-1.5 h-8 text-xs"
            size="sm"
            variant="outline"
            @click="exportCsv"
          >
            <Download class="h-3.5 w-3.5" /> CSV
          </Button>
        </div>
      </CardHeader>

      <div
        v-if="availableSources.length > 0"
        class="px-6 pb-3 flex flex-wrap gap-1.5"
      >
        <span
          v-for="src in availableSources"
          :key="src.code"
          class="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/40 px-2.5 py-0.5 text-[11px]"
        >
          <span>{{ src.label }}</span>
          <span class="text-muted-foreground">
            ({{ src.count }} baris • {{ formatMoney(src.total) }})
          </span>
          <button
            type="button"
            class="text-destructive/80 hover:text-destructive"
            :title="`Hapus semua baris sumber ${src.label}`"
            :disabled="saving"
            @click="onDeleteBatch(src.code, src.label, src.count)"
          >
            <X class="h-3 w-3" />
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
              <TableCell
                class="text-center py-8 text-sm text-muted-foreground"
                colspan="7"
              >
                Memuat rekap komisi...
              </TableCell>
            </TableRow>

            <template v-else-if="rows.length > 0">
              <template v-for="c in rows" :key="c.staff_id">
                <TableRow
                  class="cursor-pointer hover:bg-muted/40"
                  @click="toggleExpand(c.staff_id)"
                >
                  <TableCell class="pr-0">
                    <ChevronUp
                      v-if="expandedStaffId === c.staff_id"
                      class="h-4 w-4 text-muted-foreground"
                    />
                    <ChevronDown v-else class="h-4 w-4 text-muted-foreground" />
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
                    {{
                      c.pos_commission > 0 ? formatMoney(c.pos_commission) : '-'
                    }}
                  </TableCell>
                  <TableCell class="text-right whitespace-nowrap">
                    {{
                      c.adj_commission > 0 ? formatMoney(c.adj_commission) : '-'
                    }}
                  </TableCell>
                  <TableCell
                    class="text-right font-semibold whitespace-nowrap text-emerald-600 dark:text-emerald-400"
                  >
                    {{ formatMoney(c.total_commission) }}
                  </TableCell>
                </TableRow>

                <TableRow v-if="expandedStaffId === c.staff_id" class="bg-muted/20">
                  <TableCell class="p-3" colspan="7">
                    <div
                      class="overflow-x-auto rounded-md border border-border bg-background"
                    >
                      <table class="w-full text-xs">
                        <thead class="bg-muted/40 text-muted-foreground">
                          <tr>
                            <th class="text-left px-3 py-2 font-medium">Sumber</th>
                            <th class="text-left px-3 py-2 font-medium">Tanggal</th>
                            <th class="text-left px-3 py-2 font-medium">Kategori</th>
                            <th class="text-left px-3 py-2 font-medium">
                              Keterangan
                            </th>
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
                            <td class="px-3 py-1.5 whitespace-nowrap">
                              {{
                                d.source === 'pos'
                                  ? 'POS'
                                  : getCategoryLabel(d.category)
                              }}
                            </td>
                            <td class="px-3 py-1.5">{{ d.description }}</td>
                            <td class="px-3 py-1.5 text-right whitespace-nowrap">
                              {{ d.item_count }}
                            </td>
                            <td class="px-3 py-1.5 text-right whitespace-nowrap">
                              {{
                                d.subtotal !== null
                                  ? formatMoney(d.subtotal)
                                  : '-'
                              }}
                            </td>
                            <td class="px-3 py-1.5 text-right whitespace-nowrap">
                              {{
                                d.commission_rate !== null
                                  ? `${d.commission_rate}%`
                                  : '-'
                              }}
                            </td>
                            <td
                              class="px-3 py-1.5 text-right font-medium whitespace-nowrap text-emerald-600 dark:text-emerald-400"
                            >
                              {{ formatMoney(d.commission_amount) }}
                            </td>
                            <td class="px-3 py-1.5 text-right whitespace-nowrap">
                              <div
                                v-if="d.editable"
                                class="inline-flex items-center gap-1"
                              >
                                <button
                                  type="button"
                                  class="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                                  title="Edit"
                                  @click.stop="
                                    openEditModal(c.staff_name, c.staff_id, d)
                                  "
                                >
                                  <Pencil class="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  class="rounded p-1 text-destructive/80 hover:bg-destructive/10 hover:text-destructive"
                                  title="Hapus"
                                  @click.stop="onDeleteDetail(c.staff_name, d)"
                                >
                                  <Trash2 class="h-3.5 w-3.5" />
                                </button>
                              </div>
                              <span
                                v-else
                                class="text-[10px] text-muted-foreground"
                              >
                                Kasir POS
                              </span>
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
              <TableCell
                class="text-center py-8 text-sm text-muted-foreground"
                colspan="7"
              >
                Belum ada data komisi untuk
                <strong>{{ currentBranchName }}</strong> pada {{ month }}.
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </CardContent>
    </Card>

    <CommissionFormModal
      v-if="showFormModal"
      :branch-id="activeBranchId"
      :branch-name="currentBranchName"
      :month="month"
      :employees="employees"
      :categories="categories"
      :saving="saving"
      :editing-detail="editingDetail"
      :editing-staff-id="editingStaffId"
      :editing-staff-name="editingStaffName"
      :get-category-default-rate="getCategoryDefaultRate"
      :format-money="formatMoney"
      :format-role="formatRole"
      @close="showFormModal = false"
      @manage-categories="showCategoryModal = true"
      @save="handleSaveAdjustment"
    />

    <CommissionCategoryModal
      v-if="showCategoryModal"
      :branch-name="currentBranchName"
      :categories="categories"
      :category-table-ready="categoryTableReady"
      :saving="saving"
      :save-category="saveCategory"
      :delete-category="deleteCategory"
      @close="showCategoryModal = false"
    />

    <CommissionImportModal
      v-if="showImportModal && importResult"
      :result="importResult"
      :branch-id="activeBranchId"
      :branch-name="currentBranchName"
      :month="month"
      :employees="employees"
      :saving="saving"
      :format-money="formatMoney"
      :format-role="formatRole"
      @close="closeImportModal"
      @confirm="handleConfirmImport"
    />
  </div>
</template>