<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue'
import { LogIn, LogOut, RefreshCw, X, UserCheck, Clock } from 'lucide-vue-next'
import { supabase } from '@/lib/supabase'
import { useActiveBranch } from '@/composables/useActiveBranch'
import { useAuth } from '@/composables/useAuth'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  formatRole,
  formatTime,
  getWibToday,
  type Attendance,
} from '@/utils/employeeFormat'

interface StaffRow {
  id: string
  name: string
  role: string
}

const props = defineProps<{
  open: boolean
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (
    e: 'updated',
    summary: {
      selfCheckedIn: boolean
      selfCheckedOut: boolean
      presentCount: number
      totalCount: number
    }
  ): void
  (e: 'error', msg: string): void
}>()

const { activeBranchId, activeBranch } = useActiveBranch()
const { profile } = useAuth()

const loading = ref(false)
const savingId = ref<string | null>(null)
const modalError = ref('')
const modalSuccess = ref('')
const staffList = ref<StaffRow[]>([])
const attendances = ref<Attendance[]>([])
const today = ref(getWibToday())

const getAtt = (empId: string) =>
  attendances.value.find((a) => a.employee_id === empId)

const sortedStaff = computed(() => {
  const myId = profile.value?.id
  if (!myId) return staffList.value
  return [...staffList.value].sort((a, b) => {
    if (a.id === myId) return -1
    if (b.id === myId) return 1
    return a.name.localeCompare(b.name, 'id')
  })
})

const presentCount = computed(
  () => attendances.value.filter((a) => a.status === 'hadir').length
)

const emitSummary = () => {
  const myId = profile.value?.id
  const myAtt = myId ? getAtt(myId) : undefined
  emit('updated', {
    selfCheckedIn: Boolean(myAtt?.check_in),
    selfCheckedOut: Boolean(myAtt?.check_out),
    presentCount: presentCount.value,
    totalCount: staffList.value.length,
  })
}

const loadData = async () => {
  today.value = getWibToday()
  loading.value = true
  modalError.value = ''
  try {
    const [empRes, attRes] = await Promise.all([
      supabase
        .from('employees')
        .select('id, name, role')
        .eq('branch_id', activeBranchId.value)
        .eq('is_active', true)
        .order('name', { ascending: true }),
      supabase
        .from('attendances')
        .select('*')
        .eq('branch_id', activeBranchId.value)
        .eq('date', today.value),
    ])
    if (empRes.error) throw empRes.error
    if (attRes.error) throw attRes.error
    staffList.value = (empRes.data ?? []) as StaffRow[]
    attendances.value = (attRes.data ?? []) as Attendance[]
    emitSummary()
  } catch (err) {
    const raw = (err as { message?: string })?.message || 'Gagal memuat absensi.'
    modalError.value = raw
  } finally {
    loading.value = false
  }
}

const formatDbError = (err: unknown): string => {
  const msg = (err as { message?: string })?.message || 'Gagal menyimpan absensi.'
  if (/row-level security|permission|policy/i.test(msg)) {
    return `Akses simpan absensi ditolak (cek RLS policy tabel attendances untuk role kasir/staff). Detail: ${msg}`
  }
  return msg
}

const clockAction = async (emp: StaffRow, action: 'in' | 'out') => {
  if (savingId.value) return
  savingId.value = emp.id
  modalError.value = ''
  modalSuccess.value = ''
  today.value = getWibToday()
  const now = new Date().toISOString()
  const existing = getAtt(emp.id)

  try {
    if (action === 'in') {
      if (existing) {
        const { error } = await supabase
          .from('attendances')
          .update({ status: 'hadir', check_in: now })
          .eq('id', existing.id)
          .eq('branch_id', activeBranchId.value)
        if (error) throw error
      } else {
        const { error } = await supabase.from('attendances').insert({
          branch_id: activeBranchId.value,
          employee_id: emp.id,
          date: today.value,
          status: 'hadir',
          check_in: now,
        })
        if (error) throw error
      }
      modalSuccess.value = `${emp.name} absen masuk pukul ${formatTime(now)}.`
    } else {
      if (!existing?.check_in) return
      const { error } = await supabase
        .from('attendances')
        .update({ check_out: now })
        .eq('id', existing.id)
        .eq('branch_id', activeBranchId.value)
      if (error) throw error
      modalSuccess.value = `${emp.name} absen pulang pukul ${formatTime(now)}.`
    }

    const { data, error } = await supabase
      .from('attendances')
      .select('*')
      .eq('branch_id', activeBranchId.value)
      .eq('date', today.value)
    if (error) throw error
    attendances.value = (data ?? []) as Attendance[]
    emitSummary()
  } catch (err) {
    const msg = formatDbError(err)
    modalError.value = msg
    emit('error', msg)
  } finally {
    savingId.value = null
  }
}

const statusLabel = (status?: Attendance['status']) => {
  if (status === 'hadir') return 'Hadir'
  if (status === 'izin') return 'Izin'
  if (status === 'sakit') return 'Sakit'
  if (status === 'alpha') return 'Alpha'
  return 'Belum Absen'
}

const statusClass = (status?: Attendance['status']) => {
  if (status === 'hadir')
    return 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
  if (status === 'izin' || status === 'sakit')
    return 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400'
  if (status === 'alpha')
    return 'border-destructive/40 bg-destructive/10 text-destructive'
  return 'border-border bg-muted text-muted-foreground'
}

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      modalSuccess.value = ''
      void loadData()
    }
  }
)

watch([activeBranchId, () => profile.value?.id], () => {
  void loadData()
})

onMounted(() => {
  void loadData()
})
</script>

<template>
  <div
    v-if="open"
    class="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 print:hidden"
    @click.self="emit('close')"
  >
    <Card class="w-full max-w-md bg-background border-border max-h-[88dvh] flex flex-col">
      <CardHeader class="pb-3 border-b border-border flex flex-row items-start justify-between gap-2 shrink-0">
        <div>
          <CardTitle class="text-base flex items-center gap-2">
            <UserCheck class="h-4 w-4 text-primary" />
            <span>Absensi Harian Staf</span>
          </CardTitle>
          <p class="text-xs text-muted-foreground mt-0.5 flex items-center gap-1.5">
            <span>{{ activeBranch.name }}</span>
            <span>&bull;</span>
            <Clock class="h-3 w-3" />
            <span class="font-mono">{{ today }}</span>
          </p>
        </div>
        <div class="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            class="h-8 w-8"
            :disabled="loading"
            aria-label="Muat ulang absensi"
            @click="loadData"
          >
            <RefreshCw class="h-4 w-4" :class="loading ? 'animate-spin' : ''" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            class="h-8 w-8"
            aria-label="Tutup"
            @click="emit('close')"
          >
            <X class="h-4 w-4" />
          </Button>
        </div>
      </CardHeader>

      <CardContent class="p-4 space-y-3 overflow-y-auto flex-1">
        <div class="flex items-center justify-between text-xs rounded-md bg-muted/50 px-3 py-2">
          <span class="text-muted-foreground">Total hadir hari ini</span>
          <span class="font-semibold text-foreground">{{ presentCount }} / {{ staffList.length }} staf</span>
        </div>

        <p
          v-if="modalError"
          class="text-xs rounded-md border border-destructive/30 bg-destructive/10 text-destructive px-3 py-2 break-words"
        >
          {{ modalError }}
        </p>
        <p
          v-if="modalSuccess"
          class="text-xs rounded-md border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 px-3 py-2"
        >
          {{ modalSuccess }}
        </p>

        <div v-if="loading && staffList.length === 0" class="py-8 text-center text-sm text-muted-foreground">
          Memuat daftar staf...
        </div>
        <div v-else-if="staffList.length === 0" class="py-8 text-center text-sm text-muted-foreground">
          Belum ada karyawan aktif di <b>{{ activeBranch.name }}</b>.
        </div>

        <div v-else class="space-y-2">
          <div
            v-for="emp in sortedStaff"
            :key="emp.id"
            class="rounded-lg border p-3 flex flex-col gap-2.5"
            :class="emp.id === profile?.id ? 'border-primary/50 bg-primary/5' : 'border-border'"
          >
            <div class="flex items-start justify-between gap-2">
              <div class="min-w-0">
                <div class="flex items-center gap-1.5 flex-wrap">
                  <p class="text-sm font-semibold truncate">{{ emp.name }}</p>
                  <Badge v-if="emp.id === profile?.id" variant="default" class="text-[10px] px-1.5 py-0">
                    Akun Ini
                  </Badge>
                </div>
                <p class="text-[11px] text-muted-foreground mt-0.5">
                  {{ formatRole(emp.role) }}
                  <span v-if="getAtt(emp.id)?.check_in" class="font-mono">
                    &bull; Masuk {{ formatTime(getAtt(emp.id)?.check_in || null) }}
                  </span>
                  <span v-if="getAtt(emp.id)?.check_out" class="font-mono">
                    &bull; Pulang {{ formatTime(getAtt(emp.id)?.check_out || null) }}
                  </span>
                </p>
              </div>
              <Badge variant="outline" class="text-[10px] px-1.5 py-0 shrink-0" :class="statusClass(getAtt(emp.id)?.status)">
                {{ statusLabel(getAtt(emp.id)?.status) }}
              </Badge>
            </div>

            <div class="grid grid-cols-2 gap-2">
              <Button
                size="sm"
                class="h-8 gap-1.5 text-xs"
                :variant="getAtt(emp.id)?.check_in ? 'outline' : 'default'"
                :disabled="Boolean(getAtt(emp.id)?.check_in) || savingId === emp.id"
                @click="clockAction(emp, 'in')"
              >
                <LogIn class="h-3.5 w-3.5" />
                <span>{{ getAtt(emp.id)?.check_in ? 'Sudah Masuk' : 'Masuk' }}</span>
              </Button>
              <Button
                size="sm"
                variant="outline"
                class="h-8 gap-1.5 text-xs"
                :disabled="!getAtt(emp.id)?.check_in || Boolean(getAtt(emp.id)?.check_out) || savingId === emp.id"
                @click="clockAction(emp, 'out')"
              >
                <LogOut class="h-3.5 w-3.5" />
                <span>{{ getAtt(emp.id)?.check_out ? 'Sudah Pulang' : 'Pulang' }}</span>
              </Button>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  </div>
</template>