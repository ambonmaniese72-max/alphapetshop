export const COMMISSION_CUTOFF_DAY = 20

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
] as const

export interface CommissionPeriodRange {
  periodKey: string
  startDate: string
  endDateInclusive: string
  endDateExclusive: string
  startIso: string
  endIso: string
  label: string
  shortLabel: string
}

const pad2 = (n: number) => String(n).padStart(2, '0')

export function shiftPeriodKey(ym: string, deltaMonths: number): string {
  const [rawY, rawM] = ym.split('-').map(Number)
  const y = Number.isFinite(rawY) ? rawY : new Date().getFullYear()
  const m = Number.isFinite(rawM) && rawM >= 1 && rawM <= 12 ? rawM : 1
  const total = y * 12 + (m - 1) + deltaMonths
  const nextY = Math.floor(total / 12)
  const nextM = (total % 12) + 1
  return `${nextY}-${pad2(nextM)}`
}

/**
 * Mengembalikan kunci periode gaji (format YYYY-MM) untuk tanggal tertentu (YYYY-MM-DD):
 * - Tanggal >= 20 masuk periode bulan berikutnya (cth: 2026-12-25 -> '2027-01' = 20 Des 2026 - 19 Jan 2027)
 * - Tanggal < 20 masuk periode bulan berjalan (cth: 2026-12-15 -> '2026-12' = 20 Nov 2026 - 19 Des 2026)
 */
export function getCommissionPeriodKeyForDate(dateStr: string): string {
  const m = String(dateStr || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!m) {
    const now = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Jakarta',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date())
    return getCommissionPeriodKeyForDate(now)
  }
  const baseYm = `${m[1]}-${m[2]}`
  const day = Number(m[3])
  return day >= COMMISSION_CUTOFF_DAY ? shiftPeriodKey(baseYm, 1) : baseYm
}

/**
 * Rentang cut-off 20 s/d 20 eksklusif di jam 00:00 WIB:
 * - '2026-12' -> 2026-11-20 00:00 WIB s/d < 2026-12-20 00:00 WIB (label: 20 Nov – 19 Des 2026)
 */
export function getCommissionPeriodRange(periodKey: string): CommissionPeriodRange {
  const safeKey = /^\d{4}-\d{2}$/.test(periodKey)
    ? periodKey
    : getCommissionPeriodKeyForDate('')
  const prevKey = shiftPeriodKey(safeKey, -1)
  const [py, pm] = prevKey.split('-').map(Number)
  const [cy, cm] = safeKey.split('-').map(Number)

  const startDate = `${prevKey}-${pad2(COMMISSION_CUTOFF_DAY)}`
  const endDateExclusive = `${safeKey}-${pad2(COMMISSION_CUTOFF_DAY)}`
  const endDateInclusive = `${safeKey}-${pad2(COMMISSION_CUTOFF_DAY - 1)}`

  const startIso = new Date(`${startDate}T00:00:00+07:00`).toISOString()
  const endIso = new Date(`${endDateExclusive}T00:00:00+07:00`).toISOString()

  const startMName = SHORT_MONTHS[pm - 1]
  const endMName = SHORT_MONTHS[cm - 1]
  const label =
    py === cy
      ? `${COMMISSION_CUTOFF_DAY} ${startMName} – ${COMMISSION_CUTOFF_DAY - 1} ${endMName} ${cy}`
      : `${COMMISSION_CUTOFF_DAY} ${startMName} ${py} – ${COMMISSION_CUTOFF_DAY - 1} ${endMName} ${cy}`
  const shortLabel = `${COMMISSION_CUTOFF_DAY} ${startMName} – ${COMMISSION_CUTOFF_DAY - 1} ${endMName}`

  return {
    periodKey: safeKey,
    startDate,
    endDateInclusive,
    endDateExclusive,
    startIso,
    endIso,
    label,
    shortLabel,
  }
}