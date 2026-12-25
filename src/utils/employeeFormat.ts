export interface Employee {
  id: string
  name: string
  role: string
  phone: string | null
  email?: string | null
  auth_user_id?: string | null
  is_active: boolean
}

export interface SignupRequest {
  id: string
  auth_user_id: string
  full_name: string
  email: string
  phone: string | null
  requested_note: string | null
  status: 'pending' | 'approved' | 'rejected'
  employee_id: string | null
  reviewed_at: string | null
  created_at: string
}

export interface Attendance {
  id: string
  employee_id: string
  date: string
  check_in: string | null
  check_out: string | null
  status: 'hadir' | 'izin' | 'sakit' | 'alpha'
  notes: string | null
}

export const ROLE_PRESETS = [
  { value: 'groomer', label: 'Groomer' },
  { value: 'admin', label: 'Admin' },
  { value: 'klinik', label: 'Klinik' },
  { value: 'ongkir', label: 'Ongkir' },
  { value: 'cashier', label: 'Kasir' },
  { value: 'doctor', label: 'Dokter' },
  { value: 'owner', label: 'Owner' },
] as const

export const CUSTOM_ROLE_KEY = '__custom__'

const roleLabelMap: Record<string, string> = {
  owner: 'Owner',
  admin: 'Admin',
  doctor: 'Dokter',
  cashier: 'Kasir',
  groomer: 'Groomer',
  klinik: 'Klinik',
  ongkir: 'Ongkir',
}

export const formatRole = (role: string) => {
  const clean = (role || '').trim()
  if (!clean) return '-'
  return roleLabelMap[clean.toLowerCase()] || clean
}

export const isGroomerRole = (role: string) =>
  (role || '').toLowerCase().includes('groom')

export const resolveRole = (preset: string, custom: string) =>
  (preset === CUSTOM_ROLE_KEY ? custom : preset).trim()

export const getWibToday = () =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())

export const getMonthRangeWib = (ym: string) => {
  const [y, m] = ym.split('-').map(Number)
  const startIso = new Date(`${ym}-01T00:00:00+07:00`).toISOString()
  const nextY = m === 12 ? y + 1 : y
  const nextM = String(m === 12 ? 1 : m + 1).padStart(2, '0')
  const endIso = new Date(`${nextY}-${nextM}-01T00:00:00+07:00`).toISOString()
  return { startIso, endIso }
}

export const formatRp = (val: number) =>
  new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(val || 0)

export const formatTime = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleTimeString('id-ID', {
        timeZone: 'Asia/Jakarta',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '-'

export const formatDateTimeWib = (iso: string | null) =>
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

export const formatRoleSaveError = (err: unknown) => {
  const msg = String((err as { message?: string })?.message || '')
  if (
    msg.includes('employees_role_check') ||
    msg.includes('invalid input value for enum')
  ) {
    return 'Database masih mengunci daftar role lama. Jalankan SQL pembuka constraint employees.role di Supabase SQL Editor dulu.'
  }
  return msg || 'Gagal menyimpan karyawan'
}

export const downloadCsv = (rows: (string | number)[][], filename: string) => {
  const csv =
    '\uFEFF' +
    rows
      .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
      .join('\n')
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}