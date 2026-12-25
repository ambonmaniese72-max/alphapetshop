<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { Check, Coins, Trash2, X } from 'lucide-vue-next'
import { supabase } from '@/lib/supabase'
import { cachedFetch, invalidateCache } from '@/lib/globalCache'
import { useActiveBranch } from '@/composables/useActiveBranch'
import { useCommissionCategories } from '@/composables/useCommissionCategories'
import { sortStaffForCommissionKind } from '@/composables/usePosCommission'
import {
  ONGKIR_DISTANCE_PRESETS,
  calcOngkirTariff,
  type BranchId,
} from '@/types/commission'
import type { CommissionKind, StaffOption } from '@/types/pos'
import { formatRole, formatRp, getWibToday } from '@/utils/employeeFormat'
import {
  getCommissionPeriodKeyForDate,
  getCommissionPeriodRange,
} from '@/utils/commissionPeriod'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'

interface TodayCommissionRow {
  id: string
  staff_label: string
  category: string
  source: string
  item_count: number
  commission_amount: number
  notes: string | null
}

const props = defineProps<{
  open: boolean
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'updated', count: number): void
  (e: 'error', msg: string): void
}>()

const { activeBranchId, activeBranch } = useActiveBranch()
const branchRef = computed<BranchId>(() => activeBranchId.value as BranchId)

const {
  categories,
  getCategoryLabel,
  getCategoryDefaultRate,
  fetchCategories,
} = useCommissionCategories({ branchId: branchRef })

const staffList = ref<StaffOption[]>([])
const todayRows = ref<TodayCommissionRow[]>([])
const loadingList = ref(false)
const saving = ref(false)
const localError = ref('')
const localSuccess = ref('')

const form = reactive({
  category: 'grooming',
  staff_id: '',
  entry_date: getWibToday(),
  distance_km: '',
  item_count: 1,
  sales_amount: '' as string | number,
  commission_rate: '5' as string | number,
  commission_amount: 0 as string | number,
  notes: '',
})

const periodInfo = computed(() =>
  getCommissionPeriodRange(getCommissionPeriodKeyForDate(form.entry_date))
)

const isOngkir = computed(() => form.category === 'ongkir')

const parsedKm = computed<number | null>(() => {
  const raw = String(form.distance_km ?? '').replace(',', '.').trim()
  if (!raw) return null
  const n = Number(raw)
  return Number.isFinite(n) && n >= 0 ? n : null
})

const sortedStaff = computed(() => {
  let kind: CommissionKind = 'manual'
  if (form.category === 'grooming') kind = 'grooming'
  else if (form.category === 'dokter' || form.category === 'clinic') kind = 'clinic'
  else if (form.category === 'ongkir') kind = 'ongkir'
  else if (form.category === 'hotel') kind = 'hotel'
  return sortStaffForCommissionKind(staffList.value, kind)
})

const calcFromRate = () => {
  const s = Number(form.sales_amount)
  const r = Number(form.commission_rate)
  if (Number.isFinite(s) && s > 0 && Number.isFinite(r) && r >= 0) {
    form.commission_amount = Math.round((s * r) / 100)
  }
}

const applyOngkir = () => {
  if (!isOngkir.value || parsedKm.value === null) return
  const qty = Math.max(1, Math.round(Number(form.item_count) || 1))
  const totalSales = calcOngkirTariff(parsedKm.value) * qty
  form.sales_amount = totalSales
  const r = Number(form.commission_rate)
  if (Number.isFinite(r) && r >= 0) {
    form.commission_amount = Math.round((totalSales * r) / 100)
  }
  const kmText = String(parsedKm.value).replace('.', ',')
  if (!form.notes.trim() || /^ongkir\s+[\d.,]+\s*km/i.test(form.notes.trim())) {
    form.notes = qty > 1 ? `Ongkir ${kmText} km (${qty}x)` : `Ongkir ${kmText} km`
  }
}

const selectCategory = (code: string) => {
  form.category = code
  const defRate = getCategoryDefaultRate(code)
  if (code === 'ongkir') {
    form.commission_rate = defRate ?? 10
    if (parsedKm.value !== null) applyOngkir()
    else calcFromRate()
    return
  }
  if (defRate !== null) {
    form.commission_rate = defRate
    calcFromRate()
  }
}

const quickChips = computed(() =>
  categories.value.filter((c) => c.code !== 'migrasi').slice(0, 6)
)

const todayTotal = computed(() =>
  todayRows.value.reduce((sum, r) => sum + Number(r.commission_amount || 0), 0)
)

const loadTodayAndMeta = async (force = false) => {
  const bid = activeBranchId.value
  const today = getWibToday()
  loadingList.value = true
  try {
    const [staff, rows] = await Promise.all([
      cachedFetch(
        `employees:active:${bid}`,
        async () => {
          const { data, error } = await supabase
            .from('employees')
            .select('id, branch_id, name, role')
            .eq('branch_id', bid)
            .eq('is_active', true)
            .order('name', { ascending: true })
          if (error) throw error
          return (data ?? []).map((e: any) => ({
            id: String(e.id),
            branch_id: String(e.branch_id ?? bid),
            name: String(e.name),
            role: String(e.role ?? ''),
            is_active: true,
          })) as StaffOption[]
        },
        { staleMs: 3 * 60_000, force }
      ),
      cachedFetch(
        `commission:today:${bid}:${today}`,
        async () => {
          const { data, error } = await supabase
            .from('commission_adjustments')
            .select('id, staff_label, category, source, item_count, commission_amount, notes')
            .eq('branch_id', bid)
            .eq('entry_date', today)
            .order('created_at', { ascending: false })
          if (error) throw error
          return (data ?? []) as TodayCommissionRow[]
        },
        { staleMs: 30_000, force }
      ),
      fetchCategories(force),
    ])

    if (activeBranchId.value === bid) {
      staffList.value = staff
      todayRows.value = rows
      emit('updated', rows.length)
    }
  } catch (err: any) {
    emit('error', err?.message || 'Gagal memuat data komisi cepat.')
  } finally {
    loadingList.value = false
  }
}

const resetForm = () => {
  form.staff_id = ''
  form.distance_km = ''
  form.item_count = 1
  form.sales_amount = ''
  form.commission_amount = 0
  form.notes = ''
  form.entry_date = getWibToday()
  const defRate = getCategoryDefaultRate(form.category)
  form.commission_rate = defRate !== null ? defRate : form.category === 'ongkir' ? 10 : ''
}

const submitQuickCommission = async () => {
  localError.value = ''
  localSuccess.value = ''
  const emp = staffList.value.find((e) => e.id === form.staff_id)
  if (!emp) {
    localError.value = 'Pilih karyawan penerima komisi terlebih dahulu.'
    return
  }
  const commVal = Number(form.commission_amount)
  if (!Number.isFinite(commVal) || commVal <= 0) {
    localError.value = 'Nominal komisi harus lebih dari 0.'
    return
  }

  const bid = activeBranchId.value
  const periodKey = getCommissionPeriodKeyForDate(form.entry_date)
  const range = getCommissionPeriodRange(periodKey)
  const salesVal = form.sales_amount === '' ? null : Number(form.sales_amount)
  const rateVal = form.commission_rate === '' ? null : Number(form.commission_rate)

  saving.value = true
  try {
    const { error } = await supabase.from('commission_adjustments').insert({
      branch_id: bid,
      period_month: periodKey,
      period_label: range.label,
      entry_date: form.entry_date,
      source: 'pos_manual',
      category: form.category || 'lainnya',
      staff_id: emp.id,
      staff_label: emp.name,
      is_pool: false,
      item_count: Math.max(1, Math.round(Number(form.item_count) || 1)),
      sales_amount: salesVal !== null && Number.isFinite(salesVal) ? salesVal : null,
      commission_rate: rateVal !== null && Number.isFinite(rateVal) ? rateVal : null,
      commission_amount: Math.round(commVal),
      notes: form.notes.trim() || `${getCategoryLabel(form.category)} via POS`,
      import_key: null,
    })
    if (error) throw error

    invalidateCache(`commission:recap:${bid}:`)
    invalidateCache(`commission:today:${bid}:`)
    localSuccess.value = `Tercatat: ${emp.name} (${formatRp(commVal)})`
    resetForm()
    await loadTodayAndMeta(true)
    setTimeout(() => {
      if (localSuccess.value) localSuccess.value = ''
    }, 3000)
  } catch (err: any) {
    localError.value = err?.message || 'Gagal mencatat komisi.'
  } finally {
    saving.value = false
  }
}

const removeTodayRow = async (row: TodayCommissionRow) => {
  if (!window.confirm(`Hapus catatan komisi ${row.staff_label} (${formatRp(row.commission_amount)})?`)) return
  const bid = activeBranchId.value
  try {
    const { error } = await supabase
      .from('commission_adjustments')
      .delete()
      .eq('id', row.id)
      .eq('branch_id', bid)
    if (error) throw error
    invalidateCache(`commission:recap:${bid}:`)
    invalidateCache(`commission:today:${bid}:`)
    await loadTodayAndMeta(true)
  } catch (err: any) {
    localError.value = err?.message || 'Gagal menghapus komisi.'
  }
}

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      localError.value = ''
      localSuccess.value = ''
      form.entry_date = getWibToday()
      void loadTodayAndMeta(false)
    }
  }
)

watch(activeBranchId, () => {
  form.staff_id = ''
  void loadTodayAndMeta(false)
})

onMounted(() => {
  void loadTodayAndMeta(false)
})
</script>

<template>
  <div
    v-if="open"
    class="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 sm:p-4"
    @click.self="emit('close')"
  >
    <div class="w-full max-w-md max-h-[88dvh] flex flex-col rounded-t-2xl sm:rounded-xl border border-border bg-background shadow-xl">
      <div class="flex items-center justify-between border-b border-border px-4 py-3">
        <div class="flex items-center gap-2 min-w-0">
          <Coins class="h-4 w-4 text-primary shrink-0" />
          <div class="min-w-0">
            <h3 class="text-sm font-semibold truncate">Catat Komisi — {{ activeBranch.name }}</h3>
            <p class="text-[11px] text-muted-foreground">Periode: {{ periodInfo.label }}</p>
          </div>
        </div>
        <button type="button" class="rounded p-1 text-muted-foreground hover:bg-muted" @click="emit('close')">
          <X class="h-4 w-4" />
        </button>
      </div>

      <div class="overflow-y-auto p-4 space-y-4 text-xs">
        <div class="flex flex-wrap gap-1.5">
          <button
            v-for="cat in quickChips"
            :key="cat.code"
            type="button"
            class="rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors"
            :class="
              form.category === cat.code
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-border bg-muted/40 hover:bg-muted'
            "
            @click="selectCategory(cat.code)"
          >
            {{ cat.label }}{{ cat.default_rate !== null ? ` (${cat.default_rate}%)` : '' }}
          </button>
        </div>

        <form class="space-y-2.5" @submit.prevent="submitQuickCommission">
          <div class="grid grid-cols-2 gap-2">
            <label class="space-y-1 col-span-2 sm:col-span-1">
              <span class="font-medium">Staf Penerima *</span>
              <select
                v-model="form.staff_id"
                required
                class="w-full h-9 rounded-md border border-input bg-background px-2 text-xs"
              >
                <option value="">-- Pilih Staf --</option>
                <option v-for="emp in sortedStaff" :key="emp.id" :value="emp.id">
                  {{ emp.name }} ({{ formatRole(emp.role) }})
                </option>
              </select>
            </label>
            <label class="space-y-1 col-span-2 sm:col-span-1">
              <span class="font-medium">Tanggal</span>
              <Input v-model="form.entry_date" type="date" class="h-9 text-xs" required />
            </label>
          </div>

          <div v-if="isOngkir" class="rounded-md border border-sky-500/40 bg-sky-500/5 p-2.5 space-y-2">
            <div class="flex items-center gap-2">
              <Input
                v-model="form.distance_km"
                inputmode="decimal"
                placeholder="Jarak (km)"
                class="h-8 text-xs w-28"
                @input="applyOngkir"
              />
              <div class="flex flex-wrap gap-1">
                <button
                  v-for="preset in ONGKIR_DISTANCE_PRESETS.slice(0, 4)"
                  :key="preset.km"
                  type="button"
                  class="rounded border border-border bg-background px-1.5 py-1 text-[10px]"
                  @click="form.distance_km = String(preset.km); applyOngkir()"
                >
                  {{ preset.label }}
                </button>
              </div>
            </div>
          </div>

          <div class="grid grid-cols-3 gap-2">
            <label class="space-y-1">
              <span class="font-medium">Omzet (Rp)</span>
              <Input v-model="form.sales_amount" type="number" min="0" placeholder="0" class="h-9 text-xs" @input="calcFromRate" />
            </label>
            <label class="space-y-1">
              <span class="font-medium">Rate (%)</span>
              <Input v-model="form.commission_rate" type="number" min="0" step="0.01" placeholder="5" class="h-9 text-xs" @input="calcFromRate" />
            </label>
            <label class="space-y-1">
              <span class="font-medium">Komisi (Rp) *</span>
              <Input v-model.number="form.commission_amount" type="number" min="1" required class="h-9 text-xs font-bold" />
            </label>
          </div>

          <Input v-model="form.notes" placeholder="Catatan singkat (cth: Grooming Kucing Milo / Vaksin)" class="h-9 text-xs" />

          <p v-if="localError" class="rounded bg-destructive/10 text-destructive px-2.5 py-1.5 text-[11px]">
            {{ localError }}
          </p>
          <p v-if="localSuccess" class="rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 px-2.5 py-1.5 text-[11px] font-medium">
            {{ localSuccess }}
          </p>

          <Button type="submit" size="sm" class="w-full gap-1.5" :disabled="saving">
            <Check class="h-3.5 w-3.5" />
            <span>{{ saving ? 'Menyimpan...' : 'Simpan Komisi' }}</span>
          </Button>
        </form>

        <div class="border-t border-border pt-3 space-y-2">
          <div class="flex items-center justify-between">
            <span class="font-semibold">Tercatat Hari Ini ({{ todayRows.length }})</span>
            <Badge variant="secondary" class="text-[10px] text-emerald-700 dark:text-emerald-300">
              {{ formatRp(todayTotal) }}
            </Badge>
          </div>
          <p v-if="loadingList" class="text-[11px] text-muted-foreground">Memuat...</p>
          <p v-else-if="todayRows.length === 0" class="text-[11px] text-muted-foreground">
            Belum ada komisi manual dicatat hari ini.
          </p>
          <div v-else class="space-y-1.5">
            <div
              v-for="r in todayRows"
              :key="r.id"
              class="flex items-center justify-between gap-2 rounded-md border border-border px-2.5 py-2"
            >
              <div class="min-w-0">
                <p class="font-medium truncate">
                  {{ r.staff_label }}
                  <span class="text-[10px] font-normal text-muted-foreground">· {{ getCategoryLabel(r.category) }}</span>
                </p>
                <p class="text-[10px] text-muted-foreground truncate">{{ r.notes || '-' }}</p>
              </div>
              <div class="flex items-center gap-1.5 shrink-0">
                <span class="font-semibold text-emerald-600 dark:text-emerald-400">
                  {{ formatRp(r.commission_amount) }}
                </span>
                <button
                  type="button"
                  class="rounded p-1 text-destructive/80 hover:bg-destructive/10"
                  title="Hapus"
                  @click="removeTodayRow(r)"
                >
                  <Trash2 class="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>