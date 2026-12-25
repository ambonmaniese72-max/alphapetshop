<script setup lang="ts">
import { computed, ref } from 'vue'
import { Check, Download, LogIn, LogOut, Pencil, RotateCcw, X } from 'lucide-vue-next'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  downloadCsv,
  formatRole,
  formatTime,
  getWibToday,
  type Attendance,
  type Employee,
} from '@/utils/employeeFormat'

const props = defineProps<{
  employees: Employee[]
  attendances: Attendance[]
  date: string
  branchId: string
  branchName: string
  busyEmpId?: string | null
}>()

const emit = defineEmits<{
  (e: 'update:date', value: string): void
  (e: 'upsert', empId: string, payload: Partial<Attendance>): void
  (e: 'clear', empId: string): void
}>()

const editingEmpId = ref<string | null>(null)
const editCheckIn = ref('')
const editCheckOut = ref('')

const getAtt = (empId: string) =>
  props.attendances.find((a) => a.employee_id === empId)

const toWibTimeInput = (iso: string | null | undefined) => {
  if (!iso) return ''
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(iso))
  return parts === '24:00' ? '00:00' : parts
}

const getNowWibIsoForSelectedDate = () => {
  if (props.date === getWibToday()) return new Date().toISOString()
  const nowHm = toWibTimeInput(new Date().toISOString())
  return new Date(`${props.date}T${nowHm}:00+07:00`).toISOString()
}

const combineDateAndTimeWib = (dateStr: string, hm: string): string | null => {
  const clean = hm.trim()
  if (!clean || !/^\d{2}:\d{2}$/.test(clean)) return null
  const parsed = new Date(`${dateStr}T${clean}:00+07:00`)
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString()
}

const summary = computed(() => {
  let present = 0
  let onShift = 0
  let absent = 0
  let none = 0
  for (const emp of props.employees) {
    const att = getAtt(emp.id)
    if (!att) none += 1
    else if (att.status === 'hadir') {
      present += 1
      if (att.check_in && !att.check_out) onShift += 1
    } else {
      absent += 1
    }
  }
  return { present, onShift, absent, none }
})

const onDateUpdate = (val: string | number) => {
  editingEmpId.value = null
  emit('update:date', String(val))
}

const onStatusChange = (empId: string, event: Event) => {
  const selectEl = event.target as HTMLSelectElement
  const val = selectEl.value
  const att = getAtt(empId)

  if (!val) {
    if (att && !window.confirm('Reset absensi karyawan ini menjadi Belum Absen?')) {
      selectEl.value = att.status
      return
    }
    editingEmpId.value = null
    emit('clear', empId)
    return
  }

  if (val === 'hadir') {
    emit('upsert', empId, { status: 'hadir' })
    return
  }

  // Izin / Sakit / Alpha: bersihkan jam masuk/pulang agar tidak nyangkut
  if (att?.check_in || att?.check_out) {
    const ok = window.confirm(
      `Ubah status menjadi "${val}" dan hapus jam masuk/pulang sebelumnya?`
    )
    if (!ok) {
      selectEl.value = att.status
      return
    }
  }
  editingEmpId.value = null
  emit('upsert', empId, {
    status: val as Attendance['status'],
    check_in: null,
    check_out: null,
  })
}

const clickCheckIn = (empId: string) => {
  emit('upsert', empId, {
    status: 'hadir',
    check_in: getNowWibIsoForSelectedDate(),
    check_out: null,
  })
}

const clickCheckOut = (empId: string) => {
  const att = getAtt(empId)
  const nowIso = getNowWibIsoForSelectedDate()
  emit('upsert', empId, {
    status: 'hadir',
    check_in: att?.check_in ?? nowIso,
    check_out: nowIso,
  })
}

const openEditTime = (empId: string) => {
  const att = getAtt(empId)
  editingEmpId.value = empId
  editCheckIn.value = toWibTimeInput(att?.check_in)
  editCheckOut.value = toWibTimeInput(att?.check_out)
}

const saveEditTime = (empId: string) => {
  const inIso = editCheckIn.value ? combineDateAndTimeWib(props.date, editCheckIn.value) : null
  const outIso = editCheckOut.value ? combineDateAndTimeWib(props.date, editCheckOut.value) : null
  if (inIso && outIso && new Date(outIso).getTime() < new Date(inIso).getTime()) {
    window.alert('Jam pulang tidak boleh lebih awal dari jam masuk.')
    return
  }
  emit('upsert', empId, {
    status: 'hadir',
    check_in: inIso,
    check_out: outIso,
  })
  editingEmpId.value = null
}

const resetRowTime = (empId: string) => {
  if (!window.confirm('Kosongkan jam masuk & pulang untuk karyawan ini?')) return
  emit('upsert', empId, {
    check_in: null,
    check_out: null,
  })
  editingEmpId.value = null
}

const exportAttendanceCsv = () => {
  const rows: (string | number)[][] = [
    ['Outlet', 'Tanggal', 'Nama', 'Role', 'Status', 'Jam Masuk', 'Jam Pulang'],
    ...props.employees.map((e) => {
      const att = getAtt(e.id)
      return [
        props.branchName,
        props.date,
        e.name,
        formatRole(e.role),
        att?.status || '-',
        formatTime(att?.check_in || null),
        formatTime(att?.check_out || null),
      ]
    }),
  ]
  downloadCsv(rows, `absensi-${props.branchId}-${props.date}.csv`)
}
</script>

<template>
  <Card>
    <CardHeader class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3">
      <div class="space-y-1">
        <CardTitle class="text-base">Absensi Harian</CardTitle>
        <div class="flex flex-wrap gap-1.5 text-[11px]">
          <Badge variant="secondary" class="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
            Hadir: {{ summary.present }}
          </Badge>
          <Badge variant="outline" class="border-sky-500/40 text-sky-700 dark:text-sky-300">
            Sedang Shift: {{ summary.onShift }}
          </Badge>
          <Badge variant="secondary">Izin/Sakit/Alpha: {{ summary.absent }}</Badge>
          <Badge variant="outline" class="text-muted-foreground">
            Belum Absen: {{ summary.none }}
          </Badge>
        </div>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <Input
          :model-value="date"
          type="date"
          class="w-36 sm:w-40 h-8 text-xs"
          @update:model-value="onDateUpdate"
        />
        <Button
          variant="outline"
          size="sm"
          class="gap-1.5 h-8 text-xs"
          @click="exportAttendanceCsv"
        >
          <Download class="h-3.5 w-3.5" /> CSV
        </Button>
      </div>
    </CardHeader>

    <CardContent class="space-y-3">
      <div
        v-if="employees.length === 0"
        class="py-8 text-center text-sm text-muted-foreground"
      >
        Belum ada data karyawan aktif di <b>{{ branchName }}</b>. Tambahkan di tab
        <b>Data Karyawan</b>.
      </div>

      <!-- Mobile Card View (semua tombol langsung terlihat & mudah dipencet) -->
      <div v-else class="md:hidden space-y-2.5">
        <div
          v-for="emp in employees"
          :key="`m-${emp.id}`"
          class="rounded-lg border border-border p-3 space-y-2.5"
        >
          <div class="flex items-center justify-between gap-2">
            <div class="min-w-0">
              <p class="font-medium text-sm truncate">{{ emp.name }}</p>
              <Badge variant="secondary" class="text-[10px] mt-0.5">
                {{ formatRole(emp.role) }}
              </Badge>
            </div>
            <select
              :value="getAtt(emp.id)?.status || ''"
              :disabled="busyEmpId === emp.id"
              class="h-8 rounded-md border border-input bg-background px-2 text-xs shrink-0"
              @change="(e) => onStatusChange(emp.id, e)"
            >
              <option value="">Belum Absen</option>
              <option value="hadir">Hadir</option>
              <option value="izin">Izin</option>
              <option value="sakit">Sakit</option>
              <option value="alpha">Alpha</option>
            </select>
          </div>

          <div class="flex items-center justify-between text-xs text-muted-foreground font-mono bg-muted/40 rounded px-2.5 py-1.5">
            <span>Masuk: <strong class="text-foreground">{{ formatTime(getAtt(emp.id)?.check_in || null) }}</strong></span>
            <span>Pulang: <strong class="text-foreground">{{ formatTime(getAtt(emp.id)?.check_out || null) }}</strong></span>
          </div>

          <div v-if="editingEmpId === emp.id" class="rounded-md border border-primary/30 bg-primary/5 p-2.5 space-y-2">
            <div class="grid grid-cols-2 gap-2">
              <label class="text-[11px] space-y-1">
                <span class="text-muted-foreground">Jam Masuk (WIB)</span>
                <Input v-model="editCheckIn" type="time" class="h-8 text-xs" />
              </label>
              <label class="text-[11px] space-y-1">
                <span class="text-muted-foreground">Jam Pulang (WIB)</span>
                <Input v-model="editCheckOut" type="time" class="h-8 text-xs" />
              </label>
            </div>
            <div class="flex items-center gap-1.5">
              <Button size="sm" class="h-7 text-xs gap-1 flex-1" @click="saveEditTime(emp.id)">
                <Check class="h-3 w-3" /> Simpan
              </Button>
              <Button size="sm" variant="outline" class="h-7 text-xs gap-1" @click="resetRowTime(emp.id)">
                <RotateCcw class="h-3 w-3" /> Reset
              </Button>
              <Button size="sm" variant="ghost" class="h-7 px-2" @click="editingEmpId = null">
                <X class="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>

          <div v-else class="flex items-center gap-1.5">
            <Button
              size="sm"
              variant="outline"
              class="h-8 flex-1 gap-1 text-xs"
              :disabled="busyEmpId === emp.id"
              @click="getAtt(emp.id)?.check_in ? openEditTime(emp.id) : clickCheckIn(emp.id)"
            >
              <LogIn class="h-3.5 w-3.5" />
              <span>{{ getAtt(emp.id)?.check_in ? 'Ubah Masuk' : 'Masuk' }}</span>
            </Button>
            <Button
              size="sm"
              variant="outline"
              class="h-8 flex-1 gap-1 text-xs"
              :disabled="busyEmpId === emp.id"
              @click="getAtt(emp.id)?.check_out ? openEditTime(emp.id) : clickCheckOut(emp.id)"
            >
              <LogOut class="h-3.5 w-3.5" />
              <span>{{ getAtt(emp.id)?.check_out ? 'Ubah Pulang' : 'Pulang' }}</span>
            </Button>
            <Button
              size="sm"
              variant="ghost"
              class="h-8 px-2"
              title="Koreksi / Reset jam"
              @click="openEditTime(emp.id)"
            >
              <Pencil class="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      </div>

      <!-- Desktop Table View -->
      <div v-if="employees.length > 0" class="hidden md:block overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Nama</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Masuk</TableHead>
              <TableHead>Pulang</TableHead>
              <TableHead class="text-right">Aksi</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow v-for="emp in employees" :key="emp.id">
              <TableCell class="font-medium">{{ emp.name }}</TableCell>
              <TableCell>
                <Badge variant="secondary" class="text-[11px]">
                  {{ formatRole(emp.role) }}
                </Badge>
              </TableCell>
              <TableCell>
                <select
                  :value="getAtt(emp.id)?.status || ''"
                  :disabled="busyEmpId === emp.id"
                  class="h-8 rounded-md border border-input bg-background px-2 text-xs"
                  @change="(e) => onStatusChange(emp.id, e)"
                >
                  <option value="">Belum Absen</option>
                  <option value="hadir">Hadir</option>
                  <option value="izin">Izin</option>
                  <option value="sakit">Sakit</option>
                  <option value="alpha">Alpha</option>
                </select>
              </TableCell>

              <template v-if="editingEmpId === emp.id">
                <TableCell>
                  <Input v-model="editCheckIn" type="time" class="h-8 w-28 text-xs" />
                </TableCell>
                <TableCell>
                  <Input v-model="editCheckOut" type="time" class="h-8 w-28 text-xs" />
                </TableCell>
                <TableCell class="text-right space-x-1 whitespace-nowrap">
                  <Button size="sm" class="h-7 px-2 gap-1 text-xs" @click="saveEditTime(emp.id)">
                    <Check class="h-3 w-3" /> Simpan
                  </Button>
                  <Button size="sm" variant="outline" class="h-7 px-2 gap-1 text-xs" @click="resetRowTime(emp.id)">
                    <RotateCcw class="h-3 w-3" /> Reset
                  </Button>
                  <Button size="sm" variant="ghost" class="h-7 px-2" @click="editingEmpId = null">
                    <X class="h-3.5 w-3.5" />
                  </Button>
                </TableCell>
              </template>

              <template v-else>
                <TableCell class="text-xs font-mono">
                  {{ formatTime(getAtt(emp.id)?.check_in || null) }}
                </TableCell>
                <TableCell class="text-xs font-mono">
                  {{ formatTime(getAtt(emp.id)?.check_out || null) }}
                </TableCell>
                <TableCell class="text-right space-x-1.5 whitespace-nowrap">
                  <Button
                    size="sm"
                    variant="outline"
                    class="h-7 gap-1 text-xs"
                    :disabled="busyEmpId === emp.id"
                    @click="getAtt(emp.id)?.check_in ? openEditTime(emp.id) : clickCheckIn(emp.id)"
                  >
                    <LogIn class="h-3 w-3" />
                    {{ getAtt(emp.id)?.check_in ? 'Ubah' : 'Masuk' }}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    class="h-7 gap-1 text-xs"
                    :disabled="busyEmpId === emp.id"
                    @click="getAtt(emp.id)?.check_out ? openEditTime(emp.id) : clickCheckOut(emp.id)"
                  >
                    <LogOut class="h-3 w-3" />
                    {{ getAtt(emp.id)?.check_out ? 'Ubah' : 'Pulang' }}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    class="h-7 px-2"
                    title="Koreksi / Reset jam"
                    @click="openEditTime(emp.id)"
                  >
                    <Pencil class="h-3.5 w-3.5" />
                  </Button>
                </TableCell>
              </template>
            </TableRow>
          </TableBody>
        </Table>
      </div>
    </CardContent>
  </Card>
</template>