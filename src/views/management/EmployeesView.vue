<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { Plus, RefreshCw } from 'lucide-vue-next'
import { supabase } from '@/lib/supabase'
import { cachedFetch, invalidateCache } from '@/lib/globalCache'
import { useActiveBranch } from '@/composables/useActiveBranch'
import AttendanceTab from '@/components/employees/AttendanceTab.vue'
import EmployeeListTab from '@/components/employees/EmployeeListTab.vue'
import CommissionRecapTab from '@/components/employees/CommissionRecapTab.vue'
import SignupRequestsTab from '@/components/employees/SignupRequestsTab.vue'
import { Button } from '@/components/ui/button'
import { getCommissionPeriodKeyForDate } from '@/utils/commissionPeriod'
import {
  downloadCsv,
  formatDateTimeWib,
  formatRole,
  formatRp,
  getWibToday,
  type Attendance,
  type Employee,
  type SignupRequest,
} from '@/utils/employeeFormat'

const { activeBranchId, activeBranch } = useActiveBranch()

const activeTab = ref<'attendance' | 'employees' | 'requests' | 'commission'>('attendance')
const loading = ref(false)
const busyAttendanceEmpId = ref<string | null>(null)
const errorMsg = ref('')
const noticeMsg = ref('')
const showAddForm = ref(false)
const requestsTableMissing = ref(false)

const employees = ref<Employee[]>([])
const attendances = ref<Attendance[]>([])
const signupRequests = ref<SignupRequest[]>([])
const commissionTabRef = ref<{ refresh: (force?: boolean) => Promise<void> } | null>(null)

const selectedDate = ref(getWibToday())
const commMonth = ref(getCommissionPeriodKeyForDate(getWibToday()))

const activeEmployees = computed(() => employees.value.filter((e) => e.is_active))
const pendingRequestsCount = computed(
  () => signupRequests.value.filter((r) => r.status === 'pending').length
)

const fetchEmployees = async (force = false) => {
  const bid = activeBranchId.value
  const data = await cachedFetch(
    `employees:${bid}`,
    async () => {
      const { data: rows, error } = await supabase
        .from('employees')
        .select('*')
        .eq('branch_id', bid)
        .order('is_active', { ascending: false })
        .order('name', { ascending: true })
      if (error) throw error
      return (rows ?? []) as Employee[]
    },
    {
      staleMs: 3 * 60_000,
      force,
      onBackgroundUpdate: (fresh) => {
        if (activeBranchId.value === bid) employees.value = fresh
      },
    }
  )
  if (activeBranchId.value === bid) employees.value = data
}

const fetchAttendances = async (force = false) => {
  const bid = activeBranchId.value
  const dt = selectedDate.value
  const data = await cachedFetch(
    `attendance:${bid}:${dt}`,
    async () => {
      const { data: rows, error } = await supabase
        .from('attendances')
        .select('*')
        .eq('branch_id', bid)
        .eq('date', dt)
      if (error) throw error
      return (rows ?? []) as Attendance[]
    },
    {
      staleMs: 30_000,
      force,
      onBackgroundUpdate: (fresh) => {
        if (activeBranchId.value === bid && selectedDate.value === dt) {
          attendances.value = fresh
        }
      },
    }
  )
  if (activeBranchId.value === bid && selectedDate.value === dt) {
    attendances.value = data
  }
}

const fetchSignupRequests = async (force = false) => {
  const result = await cachedFetch(
    'signup_requests:all',
    async () => {
      const { data, error } = await supabase
        .from('staff_signup_requests')
        .select('*')
        .order('created_at', { ascending: false })
      if (error) {
        if (error.code === '42P01' || error.code === 'PGRST205') {
          return { missing: true, items: [] as SignupRequest[] }
        }
        throw error
      }
      return { missing: false, items: (data ?? []) as SignupRequest[] }
    },
    {
      staleMs: 30_000,
      force,
      onBackgroundUpdate: (fresh) => {
        requestsTableMissing.value = fresh.missing
        signupRequests.value = fresh.items
      },
    }
  )
  requestsTableMissing.value = result.missing
  signupRequests.value = result.items
}

const loadAll = async (force = false) => {
  loading.value = true
  errorMsg.value = ''
  try {
    await Promise.all([
      fetchEmployees(force),
      fetchAttendances(force),
      fetchSignupRequests(force),
    ])
    await commissionTabRef.value?.refresh(force)
  } catch (err) {
    errorMsg.value = (err as { message?: string })?.message || 'Gagal memuat data'
  } finally {
    loading.value = false
  }
}

const handleEmployeesOrRequestsUpdated = async () => {
  const bid = activeBranchId.value
  invalidateCache(`employees:${bid}`)
  invalidateCache(`employees:active:${bid}`)
  invalidateCache('signup_requests:all')
  await loadAll(true)
}

const showNotice = (msg: string) => {
  noticeMsg.value = msg
  setTimeout(() => {
    if (noticeMsg.value === msg) noticeMsg.value = ''
  }, 4500)
}

const upsertAttendance = async (empId: string, payload: Partial<Attendance>) => {
  errorMsg.value = ''
  busyAttendanceEmpId.value = empId
  const bid = activeBranchId.value
  const existing = attendances.value.find((a) => a.employee_id === empId)
  try {
    if (existing) {
      const { error } = await supabase
        .from('attendances')
        .update(payload)
        .eq('id', existing.id)
        .eq('branch_id', bid)
      if (error) throw error
    } else {
      const { error } = await supabase.from('attendances').insert({
        branch_id: bid,
        employee_id: empId,
        date: selectedDate.value,
        status: 'hadir',
        ...payload,
      })
      if (error) throw error
    }
    invalidateCache(`attendance:${bid}:${selectedDate.value}`)
    await fetchAttendances(true)
  } catch (err) {
    errorMsg.value =
      (err as { message?: string })?.message || 'Gagal menyimpan absensi'
  } finally {
    busyAttendanceEmpId.value = null
  }
}

const clearAttendance = async (empId: string) => {
  const existing = attendances.value.find((a) => a.employee_id === empId)
  if (!existing) return
  errorMsg.value = ''
  busyAttendanceEmpId.value = empId
  const bid = activeBranchId.value
  try {
    const { error } = await supabase
      .from('attendances')
      .delete()
      .eq('id', existing.id)
      .eq('branch_id', bid)
    if (error) throw error
    invalidateCache(`attendance:${bid}:${selectedDate.value}`)
    await fetchAttendances(true)
  } catch (err) {
    errorMsg.value =
      (err as { message?: string })?.message || 'Gagal menghapus absensi'
  } finally {
    busyAttendanceEmpId.value = null
  }
}

const toggleAddForm = () => {
  if (activeTab.value !== 'employees') {
    activeTab.value = 'employees'
    showAddForm.value = true
  } else {
    showAddForm.value = !showAddForm.value
  }
}

watch(activeBranchId, () => {
  showAddForm.value = false
  void loadAll(false)
})

watch(selectedDate, (val) => {
  if (!val) return
  fetchAttendances(false).catch((err) => {
    errorMsg.value =
      (err as { message?: string })?.message || 'Gagal memuat absensi'
  })
})

onMounted(() => void loadAll(false))
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
      <div>
        <h1 class="text-2xl font-semibold tracking-tight">
          Karyawan, Absensi &amp; Komisi
        </h1>
        <p class="text-sm text-muted-foreground">
          Kelola tim toko/klinik, absensi harian, persetujuan akun login, dan rekap komisi (cut-off 20–20) —
          Outlet: <strong class="text-foreground">{{ activeBranch.name }}</strong>.
        </p>
      </div>
      <div class="flex items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          class="gap-1.5"
          :disabled="loading"
          @click="loadAll(true)"
        >
          <RefreshCw class="h-4 w-4" :class="loading ? 'animate-spin' : ''" />
          Muat Ulang
        </Button>
        <Button size="sm" class="gap-1.5" @click="toggleAddForm">
          <Plus class="h-4 w-4" />
          Tambah Karyawan
        </Button>
      </div>
    </div>

    <p v-if="errorMsg" class="text-sm text-destructive">{{ errorMsg }}</p>
    <p
      v-if="noticeMsg"
      class="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-700 dark:text-emerald-300"
    >
      {{ noticeMsg }}
    </p>

    <div class="inline-flex rounded-md border border-border p-1 bg-muted/40 w-fit overflow-x-auto max-w-full">
      <button
        class="px-3 py-1.5 text-sm font-medium rounded-sm transition-colors whitespace-nowrap"
        :class="
          activeTab === 'attendance'
            ? 'bg-background text-foreground shadow-sm'
            : 'text-muted-foreground hover:text-foreground'
        "
        @click="activeTab = 'attendance'"
      >
        Absensi Harian
      </button>
      <button
        class="px-3 py-1.5 text-sm font-medium rounded-sm transition-colors whitespace-nowrap"
        :class="
          activeTab === 'employees'
            ? 'bg-background text-foreground shadow-sm'
            : 'text-muted-foreground hover:text-foreground'
        "
        @click="activeTab = 'employees'"
      >
        Data Karyawan ({{ employees.length }})
      </button>
      <button
        class="px-3 py-1.5 text-sm font-medium rounded-sm transition-colors whitespace-nowrap flex items-center gap-1.5"
        :class="
          activeTab === 'requests'
            ? 'bg-background text-foreground shadow-sm'
            : 'text-muted-foreground hover:text-foreground'
        "
        @click="activeTab = 'requests'"
      >
        <span>Permintaan Akun</span>
        <span
          v-if="pendingRequestsCount > 0"
          class="inline-flex min-w-[18px] items-center justify-center rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white"
        >
          {{ pendingRequestsCount }}
        </span>
      </button>
      <button
        class="px-3 py-1.5 text-sm font-medium rounded-sm transition-colors whitespace-nowrap"
        :class="
          activeTab === 'commission'
            ? 'bg-background text-foreground shadow-sm'
            : 'text-muted-foreground hover:text-foreground'
        "
        @click="activeTab = 'commission'; commissionTabRef?.refresh(false)"
      >
        Rekap Komisi
      </button>
    </div>

    <AttendanceTab
      v-if="activeTab === 'attendance'"
      v-model:date="selectedDate"
      :employees="activeEmployees"
      :attendances="attendances"
      :branch-id="activeBranchId"
      :branch-name="activeBranch.name"
      :busy-emp-id="busyAttendanceEmpId"
      @upsert="upsertAttendance"
      @clear="clearAttendance"
    />

    <EmployeeListTab
      v-else-if="activeTab === 'employees'"
      v-model:show-add-form="showAddForm"
      :employees="employees"
      :branch-id="activeBranchId"
      :branch-name="activeBranch.name"
      @saved="handleEmployeesOrRequestsUpdated"
      @error="(msg) => (errorMsg = msg)"
    />

    <SignupRequestsTab
      v-else-if="activeTab === 'requests'"
      :requests="signupRequests"
      :employees="employees"
      :branch-id="activeBranchId"
      :branch-name="activeBranch.name"
      :table-missing="requestsTableMissing"
      @updated="handleEmployeesOrRequestsUpdated"
      @error="(msg) => (errorMsg = msg)"
      @notice="showNotice"
    />

    <div v-else class="space-y-4">
      <CommissionRecapTab
        ref="commissionTabRef"
        v-model:month="commMonth"
        :employees="employees"
        :format-money="formatRp"
        :format-role="formatRole"
        :format-date-time="formatDateTimeWib"
        :download-csv="downloadCsv"
      />
    </div>
  </div>
</template>