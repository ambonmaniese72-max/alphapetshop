<script setup lang="ts">
import { computed, ref } from 'vue'
import { Check, Link2, Trash2, UserPlus, X } from 'lucide-vue-next'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/composables/useAuth'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import {
  CUSTOM_ROLE_KEY,
  ROLE_PRESETS,
  formatDateTimeWib,
  formatRole,
  formatRoleSaveError,
  resolveRole,
  type Employee,
  type SignupRequest,
} from '@/utils/employeeFormat'

const props = defineProps<{
  requests: SignupRequest[]
  employees: Employee[]
  branchId: string
  branchName: string
  tableMissing: boolean
}>()

const emit = defineEmits<{
  (e: 'updated'): void
  (e: 'error', message: string): void
  (e: 'notice', message: string): void
}>()

const { user } = useAuth()

const activeId = ref<string | null>(null)
const approveMode = ref<'link' | 'create'>('link')
const selectedEmpId = ref('')
const newName = ref('')
const newRolePreset = ref<string>('cashier')
const newCustomRole = ref('')
const newPhone = ref('')
const busyId = ref<string | null>(null)

const pendingRequests = computed(() => props.requests.filter((r) => r.status === 'pending'))
const historyRequests = computed(() => props.requests.filter((r) => r.status !== 'pending'))

const sortedEmployees = computed(() =>
  [...props.employees].sort((a, b) => {
    const aUnlinked = a.auth_user_id ? 1 : 0
    const bUnlinked = b.auth_user_id ? 1 : 0
    if (aUnlinked !== bUnlinked) return aUnlinked - bUnlinked
    return a.name.localeCompare(b.name)
  })
)

const openPanel = (req: SignupRequest, mode: 'link' | 'create') => {
  activeId.value = req.id
  approveMode.value = mode
  selectedEmpId.value = sortedEmployees.value.find((e) => !e.auth_user_id)?.id || ''
  newName.value = req.full_name
  newRolePreset.value = 'cashier'
  newCustomRole.value = ''
  newPhone.value = req.phone || ''
  emit('error', '')
}

const closePanel = () => {
  activeId.value = null
}

const markRequestStatus = async (
  reqId: string,
  status: 'approved' | 'rejected',
  employeeId: string | null
) => {
  const { error } = await supabase
    .from('staff_signup_requests')
    .update({
      status,
      employee_id: employeeId,
      reviewed_by: user.value?.id ?? null,
      reviewed_at: new Date().toISOString(),
    })
    .eq('id', reqId)
  if (error) throw error
}

const checkAlreadyLinked = async (authUserId: string) => {
  const { data, error } = await supabase
    .from('employees')
    .select('id, name')
    .eq('auth_user_id', authUserId)
    .maybeSingle()
  if (error) throw error
  return data as { id: string; name: string } | null
}

const confirmLink = async (req: SignupRequest) => {
  const emp = props.employees.find((e) => e.id === selectedEmpId.value)
  if (!emp) {
    emit('error', 'Pilih karyawan lama yang akan dihubungkan terlebih dahulu.')
    return
  }
  if (emp.auth_user_id && emp.auth_user_id !== req.auth_user_id) {
    const ok = window.confirm(
      `Karyawan "${emp.name}" sudah terhubung ke akun lain (${emp.email || 'akun lama'}). Ganti dengan ${req.email}?`
    )
    if (!ok) return
  }

  busyId.value = req.id
  emit('error', '')
  try {
    const existing = await checkAlreadyLinked(req.auth_user_id)
    if (existing && existing.id !== emp.id) {
      throw new Error(`Akun ${req.email} sudah terhubung ke karyawan "${existing.name}".`)
    }

    const updatePayload: Record<string, unknown> = {
      auth_user_id: req.auth_user_id,
      email: req.email,
      is_active: true,
    }
    if (!emp.phone && req.phone) updatePayload.phone = req.phone

    const { error: empErr } = await supabase
      .from('employees')
      .update(updatePayload)
      .eq('id', emp.id)
      .eq('branch_id', props.branchId)
    if (empErr) throw empErr

    await markRequestStatus(req.id, 'approved', emp.id)
    activeId.value = null
    emit('notice', `Akun ${req.email} terhubung ke ${emp.name} (${props.branchName}).`)
    emit('updated')
  } catch (err) {
    emit('error', formatRoleSaveError(err))
  } finally {
    busyId.value = null
  }
}

const confirmCreate = async (req: SignupRequest) => {
  const name = newName.value.trim()
  const role = resolveRole(newRolePreset.value, newCustomRole.value)
  if (!name || !role) {
    emit('error', 'Nama dan role karyawan wajib diisi.')
    return
  }

  busyId.value = req.id
  emit('error', '')
  try {
    const existing = await checkAlreadyLinked(req.auth_user_id)
    if (existing) {
      await markRequestStatus(req.id, 'approved', existing.id)
      activeId.value = null
      emit('notice', `Akun ini ternyata sudah terhubung ke "${existing.name}". Status disinkronkan.`)
      emit('updated')
      return
    }

    const { data: inserted, error: insErr } = await supabase
      .from('employees')
      .insert({
        branch_id: props.branchId,
        auth_user_id: req.auth_user_id,
        name,
        email: req.email,
        role,
        phone: newPhone.value.trim() || null,
        is_active: true,
      })
      .select('id')
      .single()
    if (insErr) throw insErr

    await markRequestStatus(req.id, 'approved', inserted?.id ?? null)
    activeId.value = null
    emit('notice', `Karyawan baru "${name}" dibuat dan diaktifkan di ${props.branchName}.`)
    emit('updated')
  } catch (err) {
    emit('error', formatRoleSaveError(err))
  } finally {
    busyId.value = null
  }
}

const rejectRequest = async (req: SignupRequest) => {
  if (!window.confirm(`Tolak permintaan akun dari ${req.full_name} (${req.email})?`)) return
  busyId.value = req.id
  emit('error', '')
  try {
    await markRequestStatus(req.id, 'rejected', null)
    if (activeId.value === req.id) activeId.value = null
    emit('notice', `Permintaan akun ${req.email} ditolak.`)
    emit('updated')
  } catch (err) {
    emit('error', (err as { message?: string })?.message || 'Gagal menolak permintaan.')
  } finally {
    busyId.value = null
  }
}

const deleteRequest = async (req: SignupRequest) => {
  if (!window.confirm(`Hapus catatan permintaan dari ${req.email}?`)) return
  busyId.value = req.id
  emit('error', '')
  try {
    const { error } = await supabase.from('staff_signup_requests').delete().eq('id', req.id)
    if (error) throw error
    emit('updated')
  } catch (err) {
    emit('error', (err as { message?: string })?.message || 'Gagal menghapus catatan.')
  } finally {
    busyId.value = null
  }
}
</script>

<template>
  <div class="space-y-4">
    <Card v-if="tableMissing" class="border-amber-500/40 bg-amber-500/10">
      <CardContent class="pt-4 text-sm text-amber-800 dark:text-amber-200 space-y-1">
        <p class="font-semibold">Tabel persetujuan belum dibuat di database.</p>
        <p class="text-xs">
          Jalankan file migrasi <code>supabase/migrations/20261225103000_staff_signup_requests.sql</code>
          di Supabase SQL Editor terlebih dahulu.
        </p>
      </CardContent>
    </Card>

    <Card v-else>
      <CardHeader class="pb-2">
        <CardTitle class="text-base">
          Menunggu Persetujuan ({{ pendingRequests.length }})
        </CardTitle>
        <p class="text-xs text-muted-foreground">
          Target outlet aktif: <strong class="text-foreground">{{ branchName }}</strong>.
          Ganti outlet di pemilih cabang jika ingin menghubungkan atau membuat karyawan untuk cabang lain.
        </p>
      </CardHeader>
      <CardContent class="space-y-3">
        <div
          v-for="req in pendingRequests"
          :key="req.id"
          class="rounded-lg border border-border p-3 space-y-3"
        >
          <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div class="space-y-0.5 min-w-0">
              <div class="flex items-center gap-2 flex-wrap">
                <p class="font-semibold text-sm">{{ req.full_name }}</p>
                <Badge variant="outline" class="text-[10px] border-amber-500/50 text-amber-600">
                  Menunggu
                </Badge>
              </div>
              <p class="text-xs text-muted-foreground break-all">
                {{ req.email }}
                <span v-if="req.phone"> · {{ req.phone }}</span>
              </p>
              <p class="text-[11px] text-muted-foreground">
                Daftar: {{ formatDateTimeWib(req.created_at) }}
                <span v-if="req.requested_note"> · Catatan: {{ req.requested_note }}</span>
              </p>
            </div>

            <div class="flex flex-wrap gap-1.5 shrink-0">
              <Button size="sm" variant="outline" class="gap-1 h-8 text-xs" @click="openPanel(req, 'link')">
                <Link2 class="h-3.5 w-3.5" />
                Hubungkan
              </Button>
              <Button size="sm" class="gap-1 h-8 text-xs" @click="openPanel(req, 'create')">
                <UserPlus class="h-3.5 w-3.5" />
                Karyawan Baru
              </Button>
              <Button
                size="sm"
                variant="ghost"
                class="h-8 px-2 text-destructive hover:text-destructive"
                :disabled="busyId === req.id"
                @click="rejectRequest(req)"
              >
                <X class="h-4 w-4" />
              </Button>
            </div>
          </div>

          <div
            v-if="activeId === req.id && approveMode === 'link'"
            class="rounded-md bg-muted/40 border border-border p-3 space-y-2"
          >
            <p class="text-xs font-medium">
              Pilih data karyawan lama di <strong>{{ branchName }}</strong> (tanpa duplikat, riwayat absen aman):
            </p>
            <div class="flex flex-col sm:flex-row gap-2">
              <select
                v-model="selectedEmpId"
                class="h-9 flex-1 rounded-md border border-input bg-background px-2 text-sm"
              >
                <option value="">-- Pilih Karyawan --</option>
                <option v-for="emp in sortedEmployees" :key="emp.id" :value="emp.id">
                  {{ emp.name }} ({{ formatRole(emp.role) }}){{ emp.auth_user_id ? ' — sudah terhubung' : ' — belum ada login' }}
                </option>
              </select>
              <div class="flex gap-2">
                <Button size="sm" class="gap-1" :disabled="busyId === req.id || !selectedEmpId" @click="confirmLink(req)">
                  <Check class="h-3.5 w-3.5" />
                  {{ busyId === req.id ? '...' : 'Simpan & Aktifkan' }}
                </Button>
                <Button size="sm" variant="outline" @click="closePanel">Batal</Button>
              </div>
            </div>
          </div>

          <div
            v-if="activeId === req.id && approveMode === 'create'"
            class="rounded-md bg-muted/40 border border-border p-3 space-y-2"
          >
            <p class="text-xs font-medium">
              Buat baris karyawan baru di <strong>{{ branchName }}</strong> & aktifkan login:
            </p>
            <div class="grid sm:grid-cols-3 gap-2">
              <Input v-model="newName" class="h-9 text-sm" placeholder="Nama karyawan" />
              <div class="space-y-1">
                <select
                  v-model="newRolePreset"
                  class="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
                >
                  <option v-for="r in ROLE_PRESETS" :key="r.value" :value="r.value">
                    {{ r.label }}
                  </option>
                  <option :value="CUSTOM_ROLE_KEY">Isi sendiri...</option>
                </select>
                <Input
                  v-if="newRolePreset === CUSTOM_ROLE_KEY"
                  v-model="newCustomRole"
                  class="h-8 text-xs"
                  placeholder="Role bebas..."
                />
              </div>
              <Input v-model="newPhone" class="h-9 text-sm" placeholder="No. HP (opsional)" />
            </div>
            <div class="flex gap-2">
              <Button size="sm" class="gap-1" :disabled="busyId === req.id" @click="confirmCreate(req)">
                <Check class="h-3.5 w-3.5" />
                {{ busyId === req.id ? '...' : 'Buat & Aktifkan' }}
              </Button>
              <Button size="sm" variant="outline" @click="closePanel">Batal</Button>
            </div>
          </div>
        </div>

        <p v-if="pendingRequests.length === 0" class="py-6 text-center text-sm text-muted-foreground">
          Tidak ada permintaan akun yang menunggu persetujuan.
        </p>
      </CardContent>
    </Card>

    <Card v-if="!tableMissing && historyRequests.length">
      <CardHeader class="pb-2">
        <CardTitle class="text-sm font-medium text-muted-foreground">
          Riwayat Permintaan ({{ historyRequests.length }})
        </CardTitle>
      </CardHeader>
      <CardContent class="space-y-2">
        <div
          v-for="req in historyRequests"
          :key="req.id"
          class="flex items-center justify-between gap-2 rounded-md border border-border/60 px-3 py-2 text-xs"
        >
          <div class="min-w-0">
            <p class="font-medium truncate">{{ req.full_name }} — <span class="text-muted-foreground font-normal">{{ req.email }}</span></p>
            <p class="text-[11px] text-muted-foreground">
              {{ formatDateTimeWib(req.reviewed_at || req.created_at) }}
            </p>
          </div>
          <div class="flex items-center gap-2 shrink-0">
            <Badge
              variant="secondary"
              :class="
                req.status === 'approved'
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : 'bg-destructive/15 text-destructive'
              "
            >
              {{ req.status === 'approved' ? 'Disetujui' : 'Ditolak' }}
            </Badge>
            <Button
              size="sm"
              variant="ghost"
              class="h-7 px-1.5 text-muted-foreground hover:text-destructive"
              :disabled="busyId === req.id"
              @click="deleteRequest(req)"
            >
              <Trash2 class="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  </div>
</template>