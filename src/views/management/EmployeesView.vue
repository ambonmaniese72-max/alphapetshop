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
import {
  Plus, RefreshCw, LogIn, LogOut, Trash2, Download,
  Pencil, Check, X, ChevronDown, ChevronUp,
} from 'lucide-vue-next'

interface Employee {
  id: string
  name: string
  role: string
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

interface CommissionDetail {
  key: string
  invoice_id: string
  paid_at: string | null
  customer_name: string
  description: string
  subtotal: number
  commission_rate: number
  commission_amount: number
}

interface CommissionRow {
  staff_id: string
  staff_name: string
  staff_role: string
  tx_count: number
  total_sales: number
  total_commission: number
  details: CommissionDetail[]
}

const ROLE_PRESETS = [
  { value: 'groomer', label: 'Groomer' },
  { value: 'admin', label: 'Admin' },
  { value: 'klinik', label: 'Klinik' },
  { value: 'ongkir', label: 'Ongkir' },
  { value: 'cashier', label: 'Kasir' },
  { value: 'doctor', label: 'Dokter' },
  { value: 'owner', label: 'Owner' },
] as const

const CUSTOM_ROLE_KEY = '__custom__'

const roleLabelMap: Record<string, string> = {
  owner: 'Owner',
  admin: 'Admin',
  doctor: 'Dokter',
  cashier: 'Kasir',
  groomer: 'Groomer',
  klinik: 'Klinik',
  ongkir: 'Ongkir',
}

const formatRole = (role: string) => {
  const clean = (role || '').trim()
  if (!clean) return '-'
  return roleLabelMap[clean.toLowerCase()] || clean
}

const isGroomerRole = (role: string) => (role || '').toLowerCase().includes('groom')

const resolveRole = (preset: string, custom: string) =>
  (preset === CUSTOM_ROLE_KEY ? custom : preset).trim()

const getWibToday = () =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())

const getMonthRangeWib = (ym: string) => {
  const [y, m] = ym.split('-').map(Number)
  const startIso = new Date(`${ym}-01T00:00:00+07:00`).toISOString()
  const nextY = m === 12 ? y + 1 : y
  const nextM = String(m === 12 ? 1 : m + 1).padStart(2, '0')
  const endIso = new Date(`${nextY}-${nextM}-01T00:00:00+07:00`).toISOString()
  return { startIso, endIso }
}

const activeTab = ref<'attendance' | 'employees' | 'commission'>('attendance')
const loading = ref(false)
const errorMsg = ref('')

const employees = ref<Employee[]>([])
const attendances = ref<Attendance[]>([])
const commissions = ref<CommissionRow[]>([])
const expandedStaffId = ref<string | null>(null)

const selectedDate = ref(getWibToday())
const commMonth = ref(getWibToday().slice(0, 7)) // YYYY-MM

// Form tambah karyawan
const showAddForm = ref(false)
const newName = ref('')
const newRolePreset = ref<string>('groomer')
const newCustomRole = ref('')
const newPhone = ref('')
const saving = ref(false)

// Edit karyawan inline
const editingId = ref<string | null>(null)
const editName = ref('')
const editRolePreset = ref<string>('groomer')
const editCustomRole = ref('')
const editPhone = ref('')
const editIsActive = ref(true)
const savingEdit = ref(false)

const formatRp = (val: number) =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(val || 0)

const formatTime = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleTimeString('id-ID', {
        timeZone: 'Asia/Jakarta',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '-'

const formatDateTimeWib = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString('id-ID', {
        timeZone: 'Asia/Jakarta',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '-'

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
  const { startIso, endIso } = getMonthRangeWib(commMonth.value)

  const { data, error } = await supabase
    .from('invoice_items')
    .select('invoice_id, staff_id, description, subtotal, commission_rate, commission_amount, invoices!inner(status, paid_at, customer_name)')
    .not('staff_id', 'is', null)
    .eq('invoices.status', 'paid')
    .gte('invoices.paid_at', startIso)
    .lt('invoices.paid_at', endIso)

  if (error) throw error

  const map = new Map<string, CommissionRow>()
  ;(data ?? []).forEach((row: any, idx: number) => {
    const sid = row.staff_id as string
    const emp = employees.value.find((e) => e.id === sid)
    const inv = Array.isArray(row.invoices) ? row.invoices[0] : row.invoices
    const subtotal = Number(row.subtotal || 0)
    const commRate = Number(row.commission_rate || 0)
    const commAmt = Number(row.commission_amount || 0)

    if (!map.has(sid)) {
      map.set(sid, {
        staff_id: sid,
        staff_name: emp?.name || 'Karyawan',
        staff_role: emp?.role || '',
        tx_count: 0,
        total_sales: 0,
        total_commission: 0,
        details: [],
      })
    }

    const item = map.get(sid)!
    item.tx_count += 1
    item.total_sales += subtotal
    item.total_commission += commAmt
    item.details.push({
      key: `${row.invoice_id || 'inv'}-${idx}`,
      invoice_id: row.invoice_id || '',
      paid_at: inv?.paid_at || null,
      customer_name: inv?.customer_name || 'Walk-in Customer',
      description: row.description || '-',
      subtotal,
      commission_rate: commRate,
      commission_amount: commAmt,
    })
  })

  for (const row of map.values()) {
    row.details.sort((a, b) => (b.paid_at || '').localeCompare(a.paid_at || ''))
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

const totalCommissionTx = computed(() => commissions.value.reduce((s, c) => s + c.tx_count, 0))
const totalCommissionSales = computed(() => commissions.value.reduce((s, c) => s + c.total_sales, 0))
const totalCommissionAmount = computed(() => commissions.value.reduce((s, c) => s + c.total_commission, 0))

const toggleExpand = (sid: string) => {
  expandedStaffId.value = expandedStaffId.value === sid ? null : sid
}

const formatRoleSaveError = (err: any) => {
  const msg = String(err?.message || '')
  if (msg.includes('employees_role_check') || msg.includes('invalid input value for enum')) {
    return 'Database masih mengunci daftar role lama. Jalankan SQL pembuka constraint employees.role di Supabase SQL Editor dulu.'
  }
  return msg || 'Gagal menyimpan karyawan'
}

const handleAddEmployee = async () => {
  const name = newName.value.trim()
  const role = resolveRole(newRolePreset.value, newCustomRole.value)
  if (!name) {
    errorMsg.value = 'Nama karyawan wajib diisi.'
    return
  }
  if (!role) {
    errorMsg.value = 'Role karyawan wajib diisi.'
    return
  }
  saving.value = true
  errorMsg.value = ''
  try {
    const { error } = await supabase.from('employees').insert({
      name,
      role,
      phone: newPhone.value.trim() || null,
      is_active: true,
    })
    if (error) throw error
    newName.value = ''
    newRolePreset.value = 'groomer'
    newCustomRole.value = ''
    newPhone.value = ''
    showAddForm.value = false
    await loadAll()
  } catch (err: any) {
    errorMsg.value = formatRoleSaveError(err)
  } finally {
    saving.value = false
  }
}

const startEdit = (emp: Employee) => {
  editingId.value = emp.id
  editName.value = emp.name
  const lower = (emp.role || '').trim().toLowerCase()
  const matched = ROLE_PRESETS.find((p) => p.value === lower)
  if (matched) {
    editRolePreset.value = matched.value
    editCustomRole.value = ''
  } else {
    editRolePreset.value = CUSTOM_ROLE_KEY
    editCustomRole.value = emp.role || ''
  }
  editPhone.value = emp.phone || ''
  editIsActive.value = emp.is_active
}

const cancelEdit = () => {
  editingId.value = null
}

const saveEdit = async (emp: Employee) => {
  const name = editName.value.trim()
  const role = resolveRole(editRolePreset.value, editCustomRole.value)
  if (!name || !role) {
    errorMsg.value = 'Nama dan role tidak boleh kosong.'
    return
  }
  savingEdit.value = true
  errorMsg.value = ''
  try {
    const { error } = await supabase
      .from('employees')
      .update({
        name,
        role,
        phone: editPhone.value.trim() || null,
        is_active: editIsActive.value,
      })
      .eq('id', emp.id)
    if (error) throw error
    editingId.value = null
    await loadAll()
  } catch (err: any) {
    errorMsg.value = formatRoleSaveError(err)
  } finally {
    savingEdit.value = false
  }
}

const handleDeleteEmployee = async (emp: Employee) => {
  if (!window.confirm(`Hapus karyawan "${emp.name}"? Jika masih punya riwayat komisi, lebih aman ubah status menjadi Nonaktif lewat Edit.`)) return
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

const downloadCsv = (rows: (string | number)[][], filename: string) => {
  const csv = '\uFEFF' + rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n')
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

const exportAttendanceCsv = () => {
  const rows = [
    ['Tanggal', 'Nama', 'Role', 'Status', 'Jam Masuk', 'Jam Pulang'],
    ...activeEmployees.value.map((e) => {
      const att = getAtt(e.id)
      return [
        selectedDate.value,
        e.name,
        formatRole(e.role),
        att?.status || '-',
        formatTime(att?.check_in || null),
        formatTime(att?.check_out || null),
      ]
    }),
  ]
  downloadCsv(rows, `absensi-${selectedDate.value}.csv`)
}

const exportCommissionCsv = () => {
  const rows: (string | number)[][] = [
    ['Bulan', 'Nama Groomer', 'Role', 'Tanggal Lunas (WIB)', 'Invoice', 'Pelanggan', 'Jasa', 'Subtotal', 'Rate (%)', 'Komisi (Rp)'],
  ]
  for (const c of commissions.value) {
    for (const d of c.details) {
      rows.push([
        commMonth.value,
        c.staff_name,
        formatRole(c.staff_role),
        formatDateTimeWib(d.paid_at),
        d.invoice_id ? `INV-${d.invoice_id.slice(0, 8).toUpperCase()}` : '-',
        d.customer_name,
        d.description,
        d.subtotal,
        d.commission_rate,
        d.commission_amount,
      ])
    }
  }
  downloadCsv(rows, `rekap-komisi-${commMonth.value}.csv`)
}

onMounted(loadAll)
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
      <div>
        <h1 class="text-2xl font-semibold tracking-tight">Karyawan, Absensi & Komisi</h1>
        <p class="text-sm text-muted-foreground">Kelola tim toko/klinik, absensi harian, dan rekap komisi staf.</p>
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
    <div class="inline-flex rounded-md border border-border p-1 bg-muted/40 w-fit overflow-x-auto max-w-full">
      <button
        @click="activeTab = 'attendance'"
        class="px-3 py-1.5 text-sm font-medium rounded-sm transition-colors whitespace-nowrap"
        :class="activeTab === 'attendance' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'"
      >
        Absensi Harian
      </button>
      <button
        @click="activeTab = 'employees'"
        class="px-3 py-1.5 text-sm font-medium rounded-sm transition-colors whitespace-nowrap"
        :class="activeTab === 'employees' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'"
      >
        Data Karyawan ({{ employees.length }})
      </button>
      <button
        @click="activeTab = 'commission'; fetchCommissions()"
        class="px-3 py-1.5 text-sm font-medium rounded-sm transition-colors whitespace-nowrap"
        :class="activeTab === 'commission' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'"
      >
        Rekap Komisi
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
          Belum ada data karyawan aktif. Tambahkan di tab <b>Data Karyawan</b>.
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
                <TableCell><Badge variant="secondary" class="text-[11px]">{{ formatRole(emp.role) }}</Badge></TableCell>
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
          <form @submit.prevent="handleAddEmployee" class="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 items-start">
            <div class="space-y-1">
              <label class="text-xs font-medium">Nama</label>
              <Input v-model="newName" required placeholder="Contoh: Budi" />
            </div>
            <div class="space-y-1">
              <label class="text-xs font-medium">Role</label>
              <select v-model="newRolePreset" class="h-9 w-full rounded-md border border-input bg-background px-2 text-sm">
                <option v-for="r in ROLE_PRESETS" :key="r.value" :value="r.value">{{ r.label }}</option>
                <option :value="CUSTOM_ROLE_KEY">Isi sendiri (bebas)...</option>
              </select>
              <div v-if="newRolePreset === CUSTOM_ROLE_KEY" class="space-y-1 pt-1">
                <Input v-model="newCustomRole" required placeholder="Contoh: Groomer Senior / Kurir" class="h-8 text-xs" />
                <p class="text-[10px] text-muted-foreground">Sertakan kata "groomer" agar masuk daftar utama groomer POS.</p>
              </div>
            </div>
            <div class="space-y-1">
              <label class="text-xs font-medium">No. HP (opsional)</label>
              <Input v-model="newPhone" placeholder="08..." />
            </div>
            <div class="flex gap-2 sm:pt-5">
              <Button type="submit" :disabled="saving">{{ saving ? '...' : 'Simpan' }}</Button>
              <Button type="button" variant="outline" @click="showAddForm = false">Batal</Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardContent class="pt-4 overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nama</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>No. HP</TableHead>
                <TableHead>Status</TableHead>
                <TableHead class="text-right">Aksi</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow v-for="emp in employees" :key="emp.id">
                <template v-if="editingId === emp.id">
                  <TableCell>
                    <Input v-model="editName" class="h-8 text-xs min-w-[120px]" placeholder="Nama" />
                  </TableCell>
                  <TableCell class="space-y-1 min-w-[150px]">
                    <select v-model="editRolePreset" class="h-8 w-full rounded-md border border-input bg-background px-2 text-xs">
                      <option v-for="r in ROLE_PRESETS" :key="r.value" :value="r.value">{{ r.label }}</option>
                      <option :value="CUSTOM_ROLE_KEY">Isi sendiri (bebas)...</option>
                    </select>
                    <Input
                      v-if="editRolePreset === CUSTOM_ROLE_KEY"
                      v-model="editCustomRole"
                      class="h-7 text-xs"
                      placeholder="Role bebas..."
                    />
                  </TableCell>
                  <TableCell>
                    <Input v-model="editPhone" class="h-8 text-xs min-w-[110px]" placeholder="08..." />
                  </TableCell>
                  <TableCell>
                    <select v-model="editIsActive" class="h-8 rounded-md border border-input bg-background px-2 text-xs">
                      <option :value="true">Aktif</option>
                      <option :value="false">Nonaktif</option>
                    </select>
                  </TableCell>
                  <TableCell class="text-right whitespace-nowrap space-x-1">
                    <Button size="sm" variant="outline" class="h-7 px-2" :disabled="savingEdit" @click="saveEdit(emp)">
                      <Check class="h-3.5 w-3.5" />
                    </Button>
                    <Button size="sm" variant="ghost" class="h-7 px-2" @click="cancelEdit">
                      <X class="h-3.5 w-3.5" />
                    </Button>
                  </TableCell>
                </template>
                <template v-else>
                  <TableCell class="font-medium">{{ emp.name }}</TableCell>
                  <TableCell>
                    <div class="flex items-center gap-1.5 flex-wrap">
                      <Badge
                        variant="secondary"
                        :class="isGroomerRole(emp.role) ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : ''"
                      >
                        {{ formatRole(emp.role) }}
                      </Badge>
                      <span v-if="isGroomerRole(emp.role)" class="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium">Groomer POS</span>
                    </div>
                  </TableCell>
                  <TableCell class="text-sm text-muted-foreground">{{ emp.phone || '-' }}</TableCell>
                  <TableCell>
                    <Badge variant="secondary" :class="emp.is_active ? 'text-[11px]' : 'text-[11px] opacity-60'">
                      {{ emp.is_active ? 'Aktif' : 'Nonaktif' }}
                    </Badge>
                  </TableCell>
                  <TableCell class="text-right whitespace-nowrap space-x-1">
                    <Button size="sm" variant="ghost" class="h-8 px-2" @click="startEdit(emp)">
                      <Pencil class="h-4 w-4" />
                    </Button>
                    <Button size="sm" variant="ghost" class="h-8 px-2 text-destructive hover:text-destructive" @click="handleDeleteEmployee(emp)">
                      <Trash2 class="h-4 w-4" />
                    </Button>
                  </TableCell>
                </template>
              </TableRow>
              <TableRow v-if="employees.length === 0">
                <TableCell colspan="5" class="text-center py-8 text-sm text-muted-foreground">Belum ada data karyawan.</TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>

    <!-- TAB: REKAP KOMISI 5% -->
    <div v-else class="space-y-4">
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Card>
          <CardContent class="pt-4">
            <p class="text-xs text-muted-foreground">Total Jasa Grooming Lunas</p>
            <p class="text-xl font-semibold mt-0.5">{{ totalCommissionTx }} item</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent class="pt-4">
            <p class="text-xs text-muted-foreground">Total Omzet Jasa</p>
            <p class="text-xl font-semibold mt-0.5">{{ formatRp(totalCommissionSales) }}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent class="pt-4">
            <p class="text-xs text-muted-foreground">Total Komisi Staf</p>
            <p class="text-xl font-semibold mt-0.5 text-emerald-600 dark:text-emerald-400">{{ formatRp(totalCommissionAmount) }}</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-2">
          <CardTitle class="text-base">Rekap Komisi</CardTitle>
          <div class="flex items-center gap-2">
            <Input v-model="commMonth" type="month" class="w-40 h-8 text-xs" @change="fetchCommissions" />
            <Button
              variant="outline"
              size="sm"
              class="gap-1.5 h-8 text-xs"
              :disabled="commissions.length === 0"
              @click="exportCommissionCsv"
            >
              <Download class="h-3.5 w-3.5" /> CSV
            </Button>
          </div>
        </CardHeader>
        <CardContent class="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead class="w-8"></TableHead>
                <TableHead>Nama Groomer</TableHead>
                <TableHead class="text-right">Jumlah Jasa</TableHead>
                <TableHead class="text-right">Total Omzet Jasa</TableHead>
                <TableHead class="text-right">Total Komisi (5%)</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <template v-for="c in commissions" :key="c.staff_id">
                <TableRow class="cursor-pointer hover:bg-muted/40" @click="toggleExpand(c.staff_id)">
                  <TableCell class="pr-0">
                    <ChevronUp v-if="expandedStaffId === c.staff_id" class="h-4 w-4 text-muted-foreground" />
                    <ChevronDown v-else class="h-4 w-4 text-muted-foreground" />
                  </TableCell>
                  <TableCell class="font-medium">
                    {{ c.staff_name }}
                    <span v-if="c.staff_role" class="ml-1.5 text-[11px] font-normal text-muted-foreground">({{ formatRole(c.staff_role) }})</span>
                  </TableCell>
                  <TableCell class="text-right">{{ c.tx_count }}</TableCell>
                  <TableCell class="text-right">{{ formatRp(c.total_sales) }}</TableCell>
                  <TableCell class="text-right font-semibold text-emerald-600 dark:text-emerald-400">{{ formatRp(c.total_commission) }}</TableCell>
                </TableRow>
                <TableRow v-if="expandedStaffId === c.staff_id" class="bg-muted/20">
                  <TableCell colspan="5" class="p-3">
                    <div class="overflow-x-auto rounded-md border border-border bg-background">
                      <table class="w-full text-xs">
                        <thead class="bg-muted/40 text-muted-foreground">
                          <tr>
                            <th class="text-left px-3 py-2 font-medium">Tanggal Lunas (WIB)</th>
                            <th class="text-left px-3 py-2 font-medium">Invoice</th>
                            <th class="text-left px-3 py-2 font-medium">Pelanggan</th>
                            <th class="text-left px-3 py-2 font-medium">Jasa</th>
                            <th class="text-right px-3 py-2 font-medium">Subtotal</th>
                            <th class="text-right px-3 py-2 font-medium">Rate</th>
                            <th class="text-right px-3 py-2 font-medium">Komisi</th>
                          </tr>
                        </thead>
                        <tbody class="divide-y divide-border">
                          <tr v-for="d in c.details" :key="d.key">
                            <td class="px-3 py-1.5 whitespace-nowrap">{{ formatDateTimeWib(d.paid_at) }}</td>
                            <td class="px-3 py-1.5 font-mono whitespace-nowrap">
                              {{ d.invoice_id ? `INV-${d.invoice_id.slice(0, 8).toUpperCase()}` : '-' }}
                            </td>
                            <td class="px-3 py-1.5">{{ d.customer_name }}</td>
                            <td class="px-3 py-1.5">{{ d.description }}</td>
                            <td class="px-3 py-1.5 text-right whitespace-nowrap">{{ formatRp(d.subtotal) }}</td>
                            <td class="px-3 py-1.5 text-right whitespace-nowrap">{{ d.commission_rate }}%</td>
                            <td class="px-3 py-1.5 text-right font-medium whitespace-nowrap text-emerald-600 dark:text-emerald-400">
                              {{ formatRp(d.commission_amount) }}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </TableCell>
                </TableRow>
              </template>
              <TableRow v-if="commissions.length === 0">
                <TableCell colspan="5" class="text-center py-8 text-sm text-muted-foreground">
                  Belum ada transaksi grooming lunas dengan komisi pada bulan ini (WIB).
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  </div>
</template>