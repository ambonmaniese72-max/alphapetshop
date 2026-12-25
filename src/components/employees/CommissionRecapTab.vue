<script setup lang="ts">
import { computed, onMounted, ref, toRef, watch } from 'vue'
import {
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Plus,
  Settings,
  Upload,
  X,
} from 'lucide-vue-next'
import { Card, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import CommissionSummaryCards from './CommissionSummaryCards.vue'
import CommissionStaffTable from './CommissionStaffTable.vue'
import CommissionFormModal from './CommissionFormModal.vue'
import CommissionCategoryModal from './CommissionCategoryModal.vue'
import CommissionImportModal from './CommissionImportModal.vue'
import { useActiveBranch } from '@/composables/useActiveBranch'
import { useCommissionRecap } from '@/composables/useCommissionRecap'
import { getCommissionPeriodKeyForDate, shiftPeriodKey } from '@/utils/commissionPeriod'
import { getWibToday } from '@/utils/employeeFormat'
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
  getMonthRange?: (month: string) => { startIso: string; endIso: string }
  downloadCsv: (rows: (string | number)[][], filename: string) => void
}>()

const emit = defineEmits<{
  'update:month': [value: string]
}>()

const { activeBranchId } = useActiveBranch()
const fileInputRef = ref<HTMLInputElement | null>(null)
const activeCategoryFilter = ref('all')

const {
  rows,
  staffCategoryTotals,
  categoryBreakdown,
  periodRange,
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
  formatRole: props.formatRole,
  formatDateTime: props.formatDateTime,
  downloadCsv: props.downloadCsv,
})

const currentActivePeriodKey = computed(() => getCommissionPeriodKeyForDate(getWibToday()))
const isCurrentPeriod = computed(() => props.month === currentActivePeriodKey.value)

const showFormModal = ref(false)
const editingDetail = ref<CommissionDetail | null>(null)
const editingStaffId = ref('')
const editingStaffName = ref('')

const showCategoryModal = ref(false)

const showImportModal = ref(false)
const parsingFile = ref(false)
const importResult = ref<ImportParseResult | null>(null)

const stepPeriod = (delta: number) => {
  emit('update:month', shiftPeriodKey(props.month, delta))
}

const jumpToCurrentPeriod = () => {
  emit('update:month', currentActivePeriodKey.value)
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
      `Hapus SEMUA ${count} baris sumber "${label}" di ${currentBranchName.value} periode ${periodRange.value.label}?`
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
  activeCategoryFilter.value = 'all'
  fetchRecap(false)
})

watch(activeBranchId, () => {
  showFormModal.value = false
  showCategoryModal.value = false
  closeImportModal()
})

onMounted(() => fetchRecap(false))
defineExpose({ refresh: (force = false) => fetchRecap(force) })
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

    <!-- Period Control Bar (Cut-off 20 - 20 WIB) -->
    <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 rounded-lg border border-border bg-card p-3">
      <div class="flex items-center gap-2 min-w-0">
        <CalendarRange class="h-4 w-4 text-primary shrink-0" />
        <div class="min-w-0">
          <p class="text-xs font-semibold leading-tight">
            Periode Cut-off 20–20 ({{ currentBranchName }})
          </p>
          <p class="text-[11px] text-muted-foreground">
            Transaksi tanggal 20 jam 00:00 WIB otomatis masuk periode berikutnya.
          </p>
        </div>
      </div>

      <div class="flex items-center gap-1.5 flex-wrap">
        <Button size="sm" variant="outline" class="h-8 px-2" title="Periode sebelumnya" @click="stepPeriod(-1)">
          <ChevronLeft class="h-4 w-4" />
        </Button>
        <span class="min-w-[175px] text-center text-xs font-semibold px-2.5 py-1.5 rounded-md border border-border bg-muted/40">
          {{ periodRange.label }}
        </span>
        <Button size="sm" variant="outline" class="h-8 px-2" title="Periode berikutnya" @click="stepPeriod(1)">
          <ChevronRight class="h-4 w-4" />
        </Button>
        <Button
          v-if="!isCurrentPeriod"
          size="sm"
          variant="ghost"
          class="h-8 text-xs text-primary"
          @click="jumpToCurrentPeriod"
        >
          Periode Ini
        </Button>
      </div>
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

    <CommissionSummaryCards
      :branch-name="currentBranchName"
      :period-label="periodRange.shortLabel"
      :staff-count="rows.length"
      :total-items="totalItems"
      :total-sales="totalSales"
      :total-pos-commission="totalPosCommission"
      :total-adj-commission="totalAdjCommission"
      :total-commission="totalCommission"
      :category-breakdown="categoryBreakdown"
      :active-category-filter="activeCategoryFilter"
      :format-money="formatMoney"
      @select-category="(code) => (activeCategoryFilter = code)"
    />

    <Card>
      <CardHeader class="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5 pb-3">
        <div>
          <CardTitle class="text-base">
            Rincian Komisi per Staf — {{ periodRange.label }}
          </CardTitle>
          <p class="text-xs text-muted-foreground mt-0.5">
            Sumber: POS otomatis, POS Manual, Admin, dan Import Excel/CSV.
          </p>
        </div>
        <div class="flex flex-wrap items-center gap-1.5">
          <Button class="gap-1.5 h-8 text-xs" size="sm" @click="openCreateModal">
            <Plus class="h-3.5 w-3.5" /> Tambah Komisi
          </Button>
          <Button class="gap-1.5 h-8 text-xs" size="sm" variant="outline" @click="showCategoryModal = true">
            <Settings class="h-3.5 w-3.5" /> Kategori
          </Button>
          <Button
            :disabled="parsingFile"
            class="gap-1.5 h-8 text-xs"
            size="sm"
            variant="outline"
            @click="triggerFilePick"
          >
            <Upload class="h-3.5 w-3.5" />
            {{ parsingFile ? 'Membaca...' : 'Import' }}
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

      <div v-if="availableSources.length > 0" class="px-6 pb-3 flex flex-wrap gap-1.5">
        <span
          v-for="src in availableSources"
          :key="src.code"
          class="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/40 px-2.5 py-0.5 text-[11px]"
        >
          <span>{{ src.label }}</span>
          <span class="text-muted-foreground">({{ src.count }} • {{ formatMoney(src.total) }})</span>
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

      <CommissionStaffTable
        v-model:active-category-filter="activeCategoryFilter"
        :rows="rows"
        :staff-category-totals="staffCategoryTotals"
        :loading="loading"
        :period-label="periodRange.label"
        :branch-name="currentBranchName"
        :format-money="formatMoney"
        :format-role="formatRole"
        :format-date-time="formatDateTime"
        :get-category-label="getCategoryLabel"
        @edit="openEditModal"
        @delete="onDeleteDetail"
      />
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