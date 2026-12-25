<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { X } from 'lucide-vue-next'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  ONGKIR_DISTANCE_PRESETS,
  calcOngkirTariff,
  type BranchId,
  type CommissionAdjustmentPayload,
  type CommissionCategory,
  type CommissionCategoryItem,
  type CommissionDetail,
  type CommissionEmployeeLite,
} from '@/types/commission'
import { getWibToday } from '@/utils/employeeFormat'
import { getCommissionPeriodKeyForDate, getCommissionPeriodRange } from '@/utils/commissionPeriod'

const props = defineProps<{
  branchId: BranchId
  branchName: string
  month: string
  employees: CommissionEmployeeLite[]
  categories: CommissionCategoryItem[]
  saving: boolean
  editingDetail: CommissionDetail | null
  editingStaffId: string
  editingStaffName: string
  getCategoryDefaultRate: (code: string) => number | null
  formatMoney: (val: number) => string
  formatRole: (role: string) => string
}>()

const emit = defineEmits<{
  close: []
  manageCategories: []
  save: [
    data: {
      id: string | null
      payload: Omit<CommissionAdjustmentPayload, 'import_key'>
    },
  ]
}>()

const editingSource = ref('manual')
const form = reactive({
  staff_id: '',
  staff_label: '',
  is_pool: false,
  entry_date: '',
  period_month: '',
  period_label: '',
  category: 'grooming' as CommissionCategory,
  distance_km: '' as string | number,
  item_count: 1,
  sales_amount: '' as string | number,
  commission_rate: '' as string | number,
  commission_amount: 0 as string | number,
  notes: '',
})

const isEditing = computed(() => Boolean(props.editingDetail?.id))
const isOngkirCategory = computed(() => form.category === 'ongkir')
const computedPeriodLabel = computed(() => getCommissionPeriodRange(form.period_month || props.month).label)

const parsedDistanceKm = computed<number | null>(() => {
  const raw = String(form.distance_km ?? '').replace(',', '.').trim()
  if (!raw) return null
  const n = Number(raw)
  return Number.isFinite(n) && n >= 0 ? n : null
})

const ongkirUnitTariff = computed<number | null>(() => {
  if (!isOngkirCategory.value || parsedDistanceKm.value === null) return null
  return calcOngkirTariff(parsedDistanceKm.value)
})

const hasUnknownSelectedCategory = computed(
  () =>
    Boolean(form.category) &&
    !props.categories.some((c) => c.code === form.category)
)

const populateForm = () => {
  const d = props.editingDetail
  if (d && d.id) {
    editingSource.value = d.source_code || 'manual'
    const matchedEmp = props.employees.find((e) => e.id === props.editingStaffId)
    form.staff_id = d.is_pool ? '' : matchedEmp?.id || ''
    form.staff_label = props.editingStaffName
    form.is_pool = d.is_pool
    form.entry_date = d.entry_date || ''
    form.period_month = props.month
    form.period_label = d.period_label || ''
    form.category = d.category || 'lainnya'
    const kmMatch =
      d.category === 'ongkir' && d.notes
        ? d.notes.match(/(\d+(?:[.,]\d+)?)\s*km/i)
        : null
    form.distance_km = kmMatch ? kmMatch[1].replace(',', '.') : ''
    form.item_count = d.item_count
    form.sales_amount = d.subtotal ?? ''
    form.commission_rate = d.commission_rate ?? ''
    form.commission_amount = d.commission_amount
    form.notes = d.notes || ''
    return
  }

  editingSource.value = 'manual'
  form.staff_id = ''
  form.staff_label = ''
  form.is_pool = false
  form.entry_date = getWibToday()
  form.period_month = getCommissionPeriodKeyForDate(form.entry_date)
  form.period_label = getCommissionPeriodRange(form.period_month).label
  const defaultCat = props.categories.some((c) => c.code === 'grooming')
    ? 'grooming'
    : props.categories[0]?.code || 'lainnya'
  form.category = defaultCat
  form.distance_km = ''
  form.item_count = 1
  form.sales_amount = ''
  form.commission_rate = props.getCategoryDefaultRate(defaultCat) ?? 5
  form.commission_amount = 0
  form.notes = ''
}

watch(() => form.entry_date, (val) => {
  if (!val || isEditing.value) return
  const nextKey = getCommissionPeriodKeyForDate(val)
  form.period_month = nextKey
  form.period_label = getCommissionPeriodRange(nextKey).label
})

watch(
  () => [props.editingDetail, props.editingStaffId, props.editingStaffName],
  populateForm,
  { immediate: true }
)

const calcFromRate = () => {
  const s = Number(form.sales_amount)
  const r = Number(form.commission_rate)
  if (Number.isFinite(s) && s > 0 && Number.isFinite(r) && r >= 0) {
    form.commission_amount = Math.round((s * r) / 100)
  }
}

const applyOngkirDistance = (updateNote = true) => {
  if (!isOngkirCategory.value || parsedDistanceKm.value === null) return
  const unit = calcOngkirTariff(parsedDistanceKm.value)
  const qty = Math.max(1, Math.round(Number(form.item_count) || 1))
  const totalSales = unit * qty
  form.sales_amount = totalSales
  const rate = Number(form.commission_rate)
  if (Number.isFinite(rate) && rate >= 0) {
    form.commission_amount = Math.round((totalSales * rate) / 100)
  }
  if (updateNote) {
    const kmLabel = String(parsedDistanceKm.value).replace('.', ',')
    const curNotes = form.notes.trim()
    if (!curNotes || /^ongkir\s+[\d.,]+\s*km/i.test(curNotes)) {
      form.notes =
        qty > 1 ? `Ongkir ${kmLabel} km (${qty}x)` : `Ongkir ${kmLabel} km`
    }
  }
}

const selectDistancePreset = (km: number) => {
  form.distance_km = String(km)
  applyOngkirDistance(true)
}

const onItemCountInput = () => {
  if (isOngkirCategory.value && parsedDistanceKm.value !== null) {
    applyOngkirDistance(true)
  }
}

const onCategoryChange = () => {
  const defRate = props.getCategoryDefaultRate(form.category)
  if (form.category === 'ongkir') {
    form.commission_rate = defRate ?? 10
    if (parsedDistanceKm.value !== null) {
      applyOngkirDistance(true)
    } else {
      calcFromRate()
    }
    return
  }
  if (defRate !== null) {
    form.commission_rate = defRate
    calcFromRate()
  }
}

const onFormEmployeePick = () => {
  if (!form.staff_id) return
  const emp = props.employees.find((e) => e.id === form.staff_id)
  if (emp) {
    form.staff_label = emp.name
    form.is_pool = false
  }
}

const submitForm = () => {
  const label = form.staff_label.trim()
  if (!label) {
    window.alert('Nama staf / akun pool wajib diisi.')
    return
  }
  const salesVal = form.sales_amount === '' ? null : Number(form.sales_amount)
  const rateVal =
    form.commission_rate === '' ? null : Number(form.commission_rate)
  const commVal = Number(form.commission_amount) || 0
  const itemVal = Math.max(1, Math.round(Number(form.item_count) || 1))

  emit('save', {
    id: props.editingDetail?.id ?? null,
    payload: {
      branch_id: props.branchId,
      period_month: /^\d{4}-\d{2}$/.test(form.period_month)
        ? form.period_month
        : props.month,
      period_label: form.period_label.trim() || null,
      entry_date: form.entry_date || null,
      source: isEditing.value ? editingSource.value : 'manual',
      category: form.category || 'lainnya',
      staff_id: form.is_pool ? null : form.staff_id || null,
      staff_label: label,
      is_pool: form.is_pool,
      item_count: itemVal,
      sales_amount:
        salesVal !== null && Number.isFinite(salesVal) ? salesVal : null,
      commission_rate:
        rateVal !== null && Number.isFinite(rateVal) ? rateVal : null,
      commission_amount: commVal,
      notes: form.notes.trim() || null,
    },
  })
}
</script>

<template>
  <div
    class="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
    @click.self="emit('close')"
  >
    <div
      class="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-lg border border-border bg-background p-5 shadow-xl space-y-4"
    >
      <div class="flex items-center justify-between">
        <div>
          <h3 class="text-base font-semibold">
            {{ isEditing ? 'Edit Baris Komisi' : 'Tambah Komisi Manual' }}
          </h3>
          <p class="text-xs text-muted-foreground">Outlet: {{ branchName }}</p>
        </div>
        <button
          type="button"
          class="rounded p-1 text-muted-foreground hover:bg-muted"
          @click="emit('close')"
        >
          <X class="h-4 w-4" />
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
            <Input
              v-model="form.staff_label"
              class="h-9 text-xs"
              placeholder="Contoh: Galih"
              required
            />
          </label>
        </div>

        <label class="flex items-center gap-2 text-xs">
          <input
            v-model="form.is_pool"
            type="checkbox"
            class="rounded border-input"
          />
          <span>Tandai sebagai akun pool (bukan staf perorangan)</span>
        </label>

        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label class="space-y-1 text-xs">
            <span class="font-medium">Periode (Cut-off 20–20)</span>
            <Input
              v-model="form.period_month"
              class="h-9 text-xs"
              required
              type="month"
            />
          </label>
          <label class="space-y-1 text-xs">
            <span class="font-medium">Tanggal Item</span>
            <Input v-model="form.entry_date" class="h-9 text-xs" type="date" />
          </label>
          <div class="space-y-1 text-xs">
            <div class="flex items-center justify-between gap-1">
              <span class="font-medium">Kategori</span>
              <button
                type="button"
                class="text-[11px] font-medium text-sky-600 hover:underline dark:text-sky-400"
                @click="emit('manageCategories')"
              >
                Kelola
              </button>
            </div>
            <select
              v-model="form.category"
              class="w-full h-9 rounded-md border border-input bg-background px-2.5 text-xs"
              @change="onCategoryChange"
            >
              <option v-for="cat in categories" :key="cat.code" :value="cat.code">
                {{ cat.label
                }}{{ cat.default_rate !== null ? ` (${cat.default_rate}%)` : '' }}
              </option>
              <option v-if="hasUnknownSelectedCategory" :value="form.category">
                {{ form.category }} (lama)
              </option>
            </select>
          </div>
        </div>

        <div
          v-if="isOngkirCategory"
          class="rounded-md border border-sky-500/40 bg-sky-500/5 p-3 space-y-2 text-xs"
        >
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="font-medium text-sky-700 dark:text-sky-300">
              Kalkulator Ongkir (Rate {{ form.commission_rate || 10 }}%)
            </span>
            <span class="text-[11px] text-muted-foreground">
              0–2 km: 10k • &gt;2–3,9 km: 15k • 4–5,9 km: 20k • +5k/2 km
            </span>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 items-end">
            <label class="space-y-1">
              <span class="font-medium text-[11px]">Jarak (km)</span>
              <Input
                v-model="form.distance_km"
                class="h-8 text-xs"
                inputmode="decimal"
                placeholder="cth: 2.5"
                type="text"
                @input="applyOngkirDistance(true)"
              />
            </label>
            <div class="sm:col-span-2 flex flex-wrap gap-1.5">
              <button
                v-for="preset in ONGKIR_DISTANCE_PRESETS"
                :key="preset.km"
                type="button"
                class="rounded border border-border bg-background px-2 py-1 text-[11px] hover:bg-muted transition-colors"
                :class="
                  parsedDistanceKm === preset.km
                    ? 'border-sky-500 bg-sky-500/15 font-medium text-sky-700 dark:text-sky-300'
                    : ''
                "
                @click="selectDistancePreset(preset.km)"
              >
                {{ preset.label }}
              </button>
            </div>
          </div>

          <p v-if="ongkirUnitTariff !== null" class="text-[11px] text-foreground/90">
            Tarif/trip: <strong>{{ formatMoney(ongkirUnitTariff) }}</strong>
            × {{ Math.max(1, Math.round(Number(form.item_count) || 1)) }} trip
            = <strong>{{ formatMoney(Number(form.sales_amount) || 0) }}</strong>
            → Komisi ({{ form.commission_rate || 0 }}%):
            <strong class="text-emerald-600 dark:text-emerald-400">
              {{ formatMoney(Number(form.commission_amount) || 0) }}
            </strong>
          </p>
        </div>

        <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <label class="space-y-1 text-xs">
            <span class="font-medium">Jumlah Item</span>
            <Input
              v-model.number="form.item_count"
              class="h-9 text-xs"
              min="1"
              type="number"
              @input="onItemCountInput"
            />
          </label>
          <label class="space-y-1 text-xs">
            <span class="font-medium">Omzet (Rp)</span>
            <Input
              v-model="form.sales_amount"
              class="h-9 text-xs"
              min="0"
              placeholder="opsional"
              type="number"
              @input="calcFromRate"
            />
          </label>
          <label class="space-y-1 text-xs">
            <span class="font-medium">Rate (%)</span>
            <Input
              v-model="form.commission_rate"
              class="h-9 text-xs"
              min="0"
              placeholder="5"
              step="0.01"
              type="number"
              @input="calcFromRate"
            />
          </label>
          <label class="space-y-1 text-xs">
            <span class="font-medium">Komisi (Rp) *</span>
            <Input
              v-model.number="form.commission_amount"
              class="h-9 text-xs font-semibold"
              min="0"
              required
              type="number"
            />
          </label>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label class="space-y-1 text-xs">
            <span class="font-medium">Label Periode (opsional)</span>
            <Input
              v-model="form.period_label"
              class="h-9 text-xs"
              :placeholder="computedPeriodLabel"
            />
          </label>
          <label class="space-y-1 text-xs">
            <span class="font-medium">Keterangan</span>
            <Input
              v-model="form.notes"
              class="h-9 text-xs"
              placeholder="Catatan transaksi / koreksi"
            />
          </label>
        </div>

        <div class="flex justify-end gap-2 pt-2">
          <Button
            size="sm"
            type="button"
            variant="outline"
            @click="emit('close')"
          >
            Batal
          </Button>
          <Button :disabled="saving" size="sm" type="submit">
            {{
              saving
                ? 'Menyimpan...'
                : isEditing
                  ? 'Simpan Perubahan'
                  : 'Tambah Komisi'
            }}
          </Button>
        </div>
      </form>
    </div>
  </div>
</template>