import { supabase } from '@/lib/supabase'
import { cachedFetch, invalidateCache, setCache } from '@/lib/globalCache'
import { getWibToday, type Attendance } from '@/utils/employeeFormat'

export interface StaffAttendanceOption {
  id: string
  name: string
  role: string
}

export interface AutoCloseResult {
  closedCount: number
  error: string | null
}

export interface BranchAttendanceData {
  today: string
  staff: StaffAttendanceOption[]
  attendances: Attendance[]
  autoClosedCount: number
  autoCloseError: string | null
}

export interface ShiftCashierOptions {
  today: string
  checkedInStaff: StaffAttendanceOption[]
  allActiveStaff: StaffAttendanceOption[]
  autoClosedCount: number
}

const getEndOfWibDayIso = (dateStr: string): string | null => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null
  const parsed = new Date(`${dateStr}T23:59:59+07:00`)
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString()
}

export const isActiveCheckIn = (att?: Attendance): boolean =>
  Boolean(att && att.status === 'hadir' && att.check_in && !att.check_out)

export const autoClosePreviousAttendances = async (
  branchId: string,
  today: string = getWibToday()
): Promise<AutoCloseResult> => {
  try {
    const { data, error } = await supabase
      .from('attendances')
      .select('id, date, check_in')
      .eq('branch_id', branchId)
      .eq('status', 'hadir')
      .not('check_in', 'is', null)
      .is('check_out', null)
      .lt('date', today)

    if (error) return { closedCount: 0, error: error.message }

    const rows = (data ?? []) as Array<{ id: string; date: string; check_in: string | null }>
    if (rows.length === 0) return { closedCount: 0, error: null }

    let closedCount = 0
    const byDate = new Map<string, string[]>()

    for (const row of rows) {
      if (!row.id || !row.date) continue
      const endIso = getEndOfWibDayIso(row.date)
      if (!endIso) continue

      const endMs = new Date(endIso).getTime()
      const inMs = row.check_in ? new Date(row.check_in).getTime() : 0

      if (row.check_in && inMs > endMs) {
        const { error: singleErr } = await supabase
          .from('attendances')
          .update({ check_out: row.check_in })
          .eq('id', row.id)
          .eq('branch_id', branchId)
          .is('check_out', null)
        if (singleErr) return { closedCount, error: singleErr.message }
        closedCount += 1
        continue
      }

      const list = byDate.get(row.date) ?? []
      list.push(row.id)
      byDate.set(row.date, list)
    }

    for (const [dateStr, ids] of byDate.entries()) {
      const endIso = getEndOfWibDayIso(dateStr)
      if (!endIso) continue
      const { error: updErr } = await supabase
        .from('attendances')
        .update({ check_out: endIso })
        .eq('branch_id', branchId)
        .in('id', ids)
        .is('check_out', null)
      if (updErr) return { closedCount, error: updErr.message }
      closedCount += ids.length
    }

    if (closedCount > 0) {
      invalidateCache(`attendance:${branchId}:`)
    }

    return { closedCount, error: null }
  } catch (err) {
    const msg = (err as { message?: string })?.message || 'Gagal auto-pulang absensi sebelumnya.'
    return { closedCount: 0, error: msg }
  }
}

export const fetchBranchAttendance = async (
  branchId: string,
  force = false
): Promise<BranchAttendanceData> => {
  const today = getWibToday()
  const autoCloseKey = `attendance:autoclose:${branchId}:${today}`
  const autoClose = await cachedFetch(
    autoCloseKey,
    () => autoClosePreviousAttendances(branchId, today),
    { staleMs: 15 * 60_000, force }
  )

  const [staff, attendances] = await Promise.all([
    cachedFetch(
      `employees:active:${branchId}`,
      async () => {
        const { data, error } = await supabase
          .from('employees')
          .select('id, name, role')
          .eq('branch_id', branchId)
          .eq('is_active', true)
          .order('name', { ascending: true })
        if (error) throw error
        return (data ?? []) as StaffAttendanceOption[]
      },
      { staleMs: 3 * 60_000, force }
    ),
    cachedFetch(
      `attendance:${branchId}:${today}`,
      async () => {
        const { data, error } = await supabase
          .from('attendances')
          .select('*')
          .eq('branch_id', branchId)
          .eq('date', today)
        if (error) throw error
        return (data ?? []) as Attendance[]
      },
      { staleMs: 30_000, force }
    ),
  ])

  return {
    today,
    staff,
    attendances,
    autoClosedCount: autoClose.closedCount,
    autoCloseError: autoClose.error,
  }
}

export const fetchShiftCashierOptions = async (
  branchId: string
): Promise<ShiftCashierOptions> => {
  const data = await fetchBranchAttendance(branchId)
  const activeIds = new Set(
    data.attendances.filter((a) => isActiveCheckIn(a)).map((a) => a.employee_id)
  )
  return {
    today: data.today,
    checkedInStaff: data.staff.filter((emp) => activeIds.has(emp.id)),
    allActiveStaff: data.staff,
    autoClosedCount: data.autoClosedCount,
  }
}

export const saveAttendanceClock = async (params: {
  branchId: string
  employeeId: string
  existing?: Attendance
  action: 'in' | 'out'
  today: string
}): Promise<{ timestamp: string; attendances: Attendance[] }> => {
  const { branchId, employeeId, existing, action, today } = params
  const now = new Date().toISOString()

  if (action === 'in') {
    if (existing) {
      const { error } = await supabase
        .from('attendances')
        .update({ status: 'hadir', check_in: now })
        .eq('id', existing.id)
        .eq('branch_id', branchId)
      if (error) throw error
    } else {
      const { error } = await supabase.from('attendances').insert({
        branch_id: branchId,
        employee_id: employeeId,
        date: today,
        status: 'hadir',
        check_in: now,
      })
      if (error) throw error
    }
  } else {
    if (!existing?.check_in) {
      throw new Error('Karyawan belum tercatat absen masuk hari ini.')
    }
    const { error } = await supabase
      .from('attendances')
      .update({ check_out: now })
      .eq('id', existing.id)
      .eq('branch_id', branchId)
    if (error) throw error
  }

  const { data, error } = await supabase
    .from('attendances')
    .select('*')
    .eq('branch_id', branchId)
    .eq('date', today)
  if (error) throw error

  const attendances = (data ?? []) as Attendance[]
  setCache(`attendance:${branchId}:${today}`, attendances, 30_000)

  return {
    timestamp: now,
    attendances,
  }
}