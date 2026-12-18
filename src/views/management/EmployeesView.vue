<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { supabase } from '@/lib/supabase'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'
import { Plus, RefreshCw, LogIn, LogOut, Trash2, Download } from 'lucide-vue-next'

interface Employee {
  id: string
  name: string
  role: 'owner' | 'admin' | 'doctor' | 'cashier' | 'groomer'
  phone: string | null
  is_active: boolean
}

interface Attendance {
  id: string
  employee_id: string
  date: string
  check_in: string | null
  check_out: string | null
  status: 'hadir' | 'izin' | 'sakit' | 'alpha'
  notes: string | null
}

interface CommissionRow {
  staff_id: string
  staff_name: string
  tx_count: number
  total_sales: number
  total_commission: number
}

const activeTab = ref<'attendance' | 'employees' | 'commission'>('attendance')
const loading = ref(false)
const errorMsg = ref('')

const employees = ref<Employee[]>([])
const attendances = ref<Attendance[]>([])
const commissions = ref<CommissionRow[]>([])

const selectedDate = ref(new Date().toISOString().slice(0, 10))
const commMonth = ref(new Date().toISOString().slice(0, 7)) // YYYY-MM

// Form tambah karyawan
const showAddForm = ref(false)
const newName = ref('')
const newRole = ref<Employee['role']>('groomer')
const newPhone = ref('')
const saving = ref(false)

const formatRp = (val: number) =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(val || 0)

const formatTime = (iso: string | null) =>
  iso ? new Date(iso).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '-'

const roleLabel: Record<Employee['role'], string> = {
  owner: 'Owner',
  admin: 'Admin',
  doctor: 'Dokter',
  cashier: 'Kasir',
  groomer: 'Groomer',
}

const fetchEmployees = async () => {
  const { data, error } = await supabase
    .from('employees')
    .select('*')
    .order('is_active', { ascending: false })
    .order('name', { ascending: true })
  if (error) throw error
  employees.value = (data ?? []) as Employee[]
}

const fetchAttendances = async () => {
  const { data, error } = await supabase
    .from('attendances')
    .select('*')
    .eq('date', selectedDate.value)
  if (error) throw error
  attendances.value = (data ?? []) as Attendance[]
}

const fetchCommissions = async () => {
  const startIso = `${commMonth.value}-01T00:00:00.000Z`
  const [y, m] = commMonth.value.split('-').map(Number)
  const endDate = new Date(Date.UTC(y, m, 1)).toISOString()

  const { data, error } = await supabase
    .from('invoice_items')
    .select('staff_id, subtotal, commission_amount, invoices!inner(status, paid_at)')
    .not('staff_id', 'is', null)
    .eq('invoices.status', 'paid')
    .gte('invoices.paid_at', startIso)
    .lt('invoices.paid_at', endDate)

  if (error) throw error

  const map = new Map<string, CommissionRow>()
  for (const row of data ?? []) {
    const sid = row.staff_id as string
    const emp = employees.value.find((e) => e.id === sid)
    if (!map.has(sid)) {
      map.set(sid, {
        staff_id: sid,
        staff_name: emp?.name || 'Karyawan',
        tx_count: 0,
        total_sales: 0,
        total_commission: 0,
      })
    }
    const item = map.get(sid)!
    item.tx_count += 1
    item.total_sales += Number(row.subtotal || 0)
    item.total_commission += Number(row.commission_amount || 0)
  }
  commissions.value = Array.from(map.values()).sort((a, b) => b.total_commission - a.total_commission)
}

const loadAll = async () => {
  loading.value = true
  errorMsg.value = ''
  try {
    await fetchEmployees()
    await fetchAttendances()
    await fetchCommissions()
  } catch (err: any) {
    errorMsg.value = err.message || 'Gagal memuat data'
  } finally {
    loading.value = false
  }
}

const activeEmployees = computed(() => employees.value.filter((e) => e.is_active))
const getAtt = (empId: string) => attendances.value.find((a) => a.employee_id === empId)

const handleAddEmployee = async () => {
  if (!newName.value.trim()) return
  saving.value = true
  errorMsg.value = ''
  try {
    const { error } = await supabase.from('employees').insert({
      name: newName.value.trim(),
      role: newRole.value,
      phone: newPhone.value.trim() || null,
      is_active: true,
    })
    if (error) throw error
    newName.value = ''
    newPhone.value = ''
    showAddForm.value = false
    await loadAll()
  } catch (err: any) {
    errorMsg.value = err.message || 'Gagal menambah karyawan'
  } finally {
    saving.value = false
  }
}

const handleDeleteEmployee = async (emp: Employee) => {
  if (!window.confirm(`Hapus karyawan "${emp.name}"?`)) return
  const { error } = await supabase.from('employees').delete().eq('id', emp.id)
  if (error) {
    errorMsg.value = error.message
    return
  }
  await loadAll()
}

const upsertAttendance = async (empId: string, payload: Partial<Attendance>) => {
  errorMsg.value = ''
  const existing = getAtt(empId)
  try {
    if (existing) {
      const { error } = await supabase.from('attendances').update(payload).eq('id', existing.id)
      if (error) throw error
    } else {
      const { error } = await supabase.from('attendances').insert({
        employee_id: empId,
        date: selectedDate.value,
        status: 'hadir',
        ...payload,
      })
      if (error) throw error
    }
    await fetchAttendances()
  } catch (err: any) {
    errorMsg.value = err.message || 'Gagal menyimpan absensi'
  }
}

const exportAttendanceCsv = () => {
  const rows = [
    ['Tanggal', 'Nama', 'Role', 'Status', 'Jam Masuk', 'Jam Pulang'],
    ...activeEmployees.value.map((e) => {
      const att = getAtt(e.id)
      return [
        selectedDate.value,
        e.name,
        roleLabel[e.role],
        att?.status || '-',
        formatTime(att?.check_in || null),
        formatTime(att?.check_out || null),
      ]
    }),
  ]
  const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n')
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `absensi-${selectedDate.value}.csv`
  a.click()
  URL.revokeObjectURL(url)
}

onMounted(loadAll)
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
      <div>
        <h1 class="text-2xl font-semibold tracking-tight">Karyawan, Absensi & Komisi</h1>
        <p class="text-sm text-muted-foreground">Kelola tim toko/klinik, absensi harian, dan rekap komisi grooming 5%.</p>
      </div>
      <div class="flex items-center gap-2">
        <Button variant="outline" size="sm" class="gap-1.5" :disabled="loading" @click="loadAll">
          <RefreshCw class="h-4 w-4" :class="loading ? 'animate-spin' : ''" />
          Muat Ulang
        </Button>
        <Button size="sm" class="gap-1.5" @click="showAddForm = !showAddForm; activeTab = 'employees'">
          <Plus class="h-4 w-4" />
          Tambah Karyawan
        </Button>
      </div>
    </div>

    <p v-if="errorMsg" class="text-sm text-destructive">{{ errorMsg }}</p>

    <!-- Tabs -->
    <div class="inline-flex rounded-md border border-border p-1 bg-muted/40 w-fit">
      <button
        @click="activeTab = 'attendance'"
        class="px-3 py-1.5 text-sm font-medium rounded-sm transition-colors"
        :class="activeTab === 'attendance' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'"
      >
        Absensi Harian
      </button>
      <button
        @click="activeTab = 'employees'"
        class="px-3 py-1.5 text-sm font-medium rounded-sm transition-colors"
        :class="activeTab === 'employees' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'"
      >
        Data Karyawan ({{ employees.length }})
      </button>
      <button
        @click="activeTab = 'commission'; fetchCommissions()"
        class="px-3 py-1.5 text-sm font-medium rounded-sm transition-colors"
        :class="activeTab === 'commission' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'"
      >
        Rekap Komisi 5%
      </button>
    </div>

    <!-- TAB: ABSENSI -->
    <Card v-if="activeTab === 'attendance'">
      <CardHeader class="flex flex-row items-center justify-between gap-2 pb-2">
        <CardTitle class="text-base">Absensi Tanggal</CardTitle>
        <div class="flex items-center gap-2">
          <Input v-model="selectedDate" type="date" class="w-40 h-8 text-xs" @change="fetchAttendances" />
          <Button variant="outline" size="sm" class="gap-1.5 h-8 text-xs" @click="exportAttendanceCsv">
            <Download class="h-3.5 w-3.5" /> CSV
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        <div v-if="activeEmployees.length === 0" class="py-8 text-center text-sm text-muted-foreground">
          Belum ada data karyawan. Tambahkan di tab <b>Data Karyawan</b>.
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
              <TableRow v-for="emp in activeEmployees" :key="emp.id">
                <TableCell class="font-medium">{{ emp.name }}</TableCell>
                <TableCell><Badge variant="secondary" class="text-[11px]">{{ roleLabel[emp.role] }}</Badge></TableCell>
                <TableCell>
                  <select
                    :value="getAtt(emp.id)?.status || ''"
                    @change="(e: any) => upsertAttendance(emp.id, { status: e.target.value })"
                    class="h-8 rounded-md border border-input bg-background px-2 text-xs"
                  >
                    <option value="">Belum Absen</option>
                    <option value="hadir">Hadir</option>
                    <option value="izin">Izin</option>
                    <option value="sakit">Sakit</option>
                    <option value="alpha">Alpha</option>
                  </select>
                </TableCell>
                <TableCell class="text-xs font-mono">{{ formatTime(getAtt(emp.id)?.check_in || null) }}</TableCell>
                <TableCell class="text-xs font-mono">{{ formatTime(getAtt(emp.id)?.check_out || null) }}</TableCell>
                <TableCell class="text-right space-x-1.5 whitespace-nowrap">
                  <Button
                    size="sm"
                    variant="outline"
                    class="h-7 gap-1 text-xs"
                    :disabled="Boolean(getAtt(emp.id)?.check_in)"
                    @click="upsertAttendance(emp.id, { status: 'hadir', check_in: new Date().toISOString() })"
                  >
                    <LogIn class="h-3 w-3" /> Masuk
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    class="h-7 gap-1 text-xs"
                    :disabled="!getAtt(emp.id)?.check_in || Boolean(getAtt(emp.id)?.check_out)"
                    @click="upsertAttendance(emp.id, { check_out: new Date().toISOString() })"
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

    <!-- TAB: DATA KARYAWAN -->
    <div v-else-if="activeTab === 'employees'" class="space-y-4">
      <Card v-if="showAddForm">
        <CardHeader class="pb-2">
          <CardTitle class="text-base">Tambah Karyawan Baru</CardTitle>
        </CardHeader>
        <CardContent>
          <form @submit.prevent="handleAddEmployee" class="grid sm:grid-cols-4 gap-3 items-end">
            <div class="space-y-1">
              <label class="text-xs font-medium">Nama</label>
              <Input v-model="newName" required placeholder="Contoh: Budi" />
            </div>
            <div class="space-y-1">
              <label class="text-xs font-medium">Role</label>
              <select v-model="newRole" class="h-9 w-full rounded-md border border-input bg-background px-2 text-sm">
                <option value="groomer">Groomer</option>
                <option value="cashier">Kasir</option>
                <option value="doctor">Dokter</option>
                <option value="admin">Admin</option>
                <option value="owner">Owner</option>
              </select>
            </div>
            <div class="space-y-1">
              <label class="text-xs font-medium">No. HP (opsional)</label>
              <Input v-model="newPhone" placeholder="08..." />
            </div>
            <div class="flex gap-2">
              <Button type="submit" :disabled="saving">{{ saving ? '...' : 'Simpan' }}</Button>
              <Button type="button" variant="outline" @click="showAddForm = false">Batal</Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardContent class="pt-4">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nama</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>No. HP</TableHead>
                <TableHead class="text-right">Aksi</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow v-for="emp in employees" :key="emp.id">
                <TableCell class="font-medium">{{ emp.name }}</TableCell>
                <TableCell><Badge variant="secondary">{{ roleLabel[emp.role] }}</Badge></TableCell>
                <TableCell class="text-sm text-muted-foreground">{{ emp.phone || '-' }}</TableCell>
                <TableCell class="text-right">
                  <Button size="sm" variant="ghost" class="text-destructive hover:text-destructive" @click="handleDeleteEmployee(emp)">
                    <Trash2 class="h-4 w-4" />
                  </Button>
                </TableCell>
              </TableRow>
              <TableRow v-if="employees.length === 0">
                <TableCell colspan="4" class="text-center py-8 text-sm text-muted-foreground">Belum ada data karyawan.</TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>

    <!-- TAB: REKAP KOMISI 5% -->
    <Card v-else>
      <CardHeader class="flex flex-row items-center justify-between gap-2 pb-2">
        <CardTitle class="text-base">Rekap Komisi Grooming (5%)</CardTitle>
        <Input v-model="commMonth" type="month" class="w-40 h-8 text-xs" @change="fetchCommissions" />
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Nama Groomer</TableHead>
              <TableHead class="text-right">Jumlah Jasa</TableHead>
              <TableHead class="text-right">Total Omzet Jasa</TableHead>
              <TableHead class="text-right">Total Komisi (5%)</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow v-for="c in commissions" :key="c.staff_id">
              <TableCell class="font-medium">{{ c.staff_name }}</TableCell>
              <TableCell class="text-right">{{ c.tx_count }}</TableCell>
              <TableCell class="text-right">{{ formatRp(c.total_sales) }}</TableCell>
              <TableCell class="text-right font-semibold text-primary">{{ formatRp(c.total_commission) }}</TableCell>
            </TableRow>
            <TableRow v-if="commissions.length === 0">
              <TableCell colspan="4" class="text-center py-8 text-sm text-muted-foreground">
                Belum ada transaksi grooming dengan komisi pada bulan ini.
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  </div>
</template>
