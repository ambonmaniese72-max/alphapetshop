<script setup lang="ts">
import { LogIn, LogOut, Download } from 'lucide-vue-next'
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
  type Attendance,
  type Employee,
} from '@/utils/employeeFormat'

const props = defineProps<{
  employees: Employee[]
  attendances: Attendance[]
  date: string
  branchId: string
  branchName: string
}>()

const emit = defineEmits<{
  (e: 'update:date', value: string): void
  (e: 'upsert', empId: string, payload: Partial<Attendance>): void
}>()

const getAtt = (empId: string) =>
  props.attendances.find((a) => a.employee_id === empId)

const onDateUpdate = (val: string | number) => {
  emit('update:date', String(val))
}

const onStatusChange = (empId: string, event: Event) => {
  const val = (event.target as HTMLSelectElement).value
  if (!val) return
  emit('upsert', empId, { status: val as Attendance['status'] })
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
    <CardHeader class="flex flex-row items-center justify-between gap-2 pb-2">
      <CardTitle class="text-base">Absensi Tanggal</CardTitle>
      <div class="flex items-center gap-2">
        <Input
          :model-value="date"
          type="date"
          class="w-40 h-8 text-xs"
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
    <CardContent>
      <div
        v-if="employees.length === 0"
        class="py-8 text-center text-sm text-muted-foreground"
      >
        Belum ada data karyawan aktif di <b>{{ branchName }}</b>. Tambahkan di tab
        <b>Data Karyawan</b>.
      </div>
      <div v-else class="overflow-x-auto">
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
                  :disabled="Boolean(getAtt(emp.id)?.check_in)"
                  @click="
                    emit('upsert', emp.id, {
                      status: 'hadir',
                      check_in: new Date().toISOString(),
                    })
                  "
                >
                  <LogIn class="h-3 w-3" /> Masuk
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  class="h-7 gap-1 text-xs"
                  :disabled="
                    !getAtt(emp.id)?.check_in ||
                    Boolean(getAtt(emp.id)?.check_out)
                  "
                  @click="
                    emit('upsert', emp.id, {
                      check_out: new Date().toISOString(),
                    })
                  "
                >
                  <LogOut class="h-3 w-3" /> Pulang
                </Button>
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </div>
    </CardContent>
  </Card>
</template>