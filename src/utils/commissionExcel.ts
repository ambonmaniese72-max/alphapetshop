import * as XLSX from 'xlsx'
import type {
  BranchId,
  CommissionCategory,
  CommissionEmployeeLite,
  CommissionRow,
  ImportParseResult,
  ImportPreviewRow,
  ImportSkippedInfo,
} from '@/types/commission'

export const normalizeStaffName = (val: string) =>
  (val || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase()

const slugify = (val: string) =>
  (val || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'item'

const MONTH_MAP: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  mei: 5,
  may: 5,
  jun: 6,
  jul: 7,
  agu: 8,
  agt: 8,
  aug: 8,
  sep: 9,
  okt: 10,
  oct: 10,
  nov: 11,
  nop: 11,
  des: 12,
  dec: 12,
}

const serialToIsoDate = (serial: number, is1904: boolean): string | null => {
  if (!Number.isFinite(serial) || serial < 30000 || serial > 70000) return null
  const adjusted = is1904 ? serial + 1462 : serial
  const ms = Date.UTC(1899, 11, 30) + Math.round(adjusted) * 86400000
  const d = new Date(ms)
  if (Number.isNaN(d.getTime())) return null
  const y = d.getUTCFullYear()
  const m = String(d.getUTCMonth() + 1).padStart(2, '0')
  const day = String(d.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

const parseFlexibleDate = (
  raw: unknown,
  periodMonth: string,
  is1904: boolean
): string | null => {
  if (raw === null || raw === undefined || raw === '') return null
  if (typeof raw === 'number') {
    return serialToIsoDate(raw, is1904)
  }
  const text = String(raw).replace(/\s+/g, ' ').trim()
  if (!text) return null

  const numericOnly = Number(text)
  if (Number.isFinite(numericOnly) && numericOnly > 30000 && numericOnly < 70000) {
    return serialToIsoDate(numericOnly, is1904)
  }

  // ISO yyyy-mm-dd
  const iso = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)
  if (iso) {
    return `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`
  }

  // Indonesian short date e.g. "12 DES", "26 NOV 2026"
  const indo = text.match(/^(\d{1,2})\s+([A-Za-z]+)(?:\s+(\d{4}))?$/)
  if (indo) {
    const dayNum = Number(indo[1])
    const monthNum = MONTH_MAP[indo[2].slice(0, 3).toLowerCase()]
    if (monthNum && dayNum >= 1 && dayNum <= 31) {
      const [pmY, pmM] = periodMonth.split('-').map(Number)
      let yearNum = indo[3] ? Number(indo[3]) : pmY || new Date().getFullYear()
      if (!indo[3] && pmM && monthNum > pmM && monthNum - pmM >= 6) {
        yearNum -= 1
      }
      return `${yearNum}-${String(monthNum).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`
    }
  }

  // dd/mm/yyyy
  const slash = text.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/)
  if (slash) {
    return `${slash[3]}-${slash[2].padStart(2, '0')}-${slash[1].padStart(2, '0')}`
  }

  return null
}

const parseFlexibleNumber = (raw: unknown): number | null => {
  if (raw === null || raw === undefined || raw === '') return null
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null
  let s = String(raw).replace(/rp/gi, '').replace(/\s+/g, '').trim()
  if (!s) return null
  s = s.replace(/%$/, '')
  if (s.includes('.') && s.includes(',')) {
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) {
      s = s.replace(/\./g, '').replace(',', '.')
    } else {
      s = s.replace(/,/g, '')
    }
  } else if (s.includes('.')) {
    const parts = s.split('.')
    if (parts.length > 2 || (parts.length === 2 && parts[1].length === 3)) {
      s = s.replace(/\./g, '')
    }
  } else if (s.includes(',')) {
    const parts = s.split(',')
    if (parts.length === 2 && parts[1].length <= 2) {
      s = s.replace(',', '.')
    } else {
      s = s.replace(/,/g, '')
    }
  }
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

const parseCategory = (raw: unknown, fallback: CommissionCategory): CommissionCategory => {
  const s = String(raw || '').toLowerCase()
  if (s.includes('groom')) return 'grooming'
  if (s.includes('dokt') || s.includes('klinik') || s.includes('clinic') || s.includes('drh')) {
    return 'dokter'
  }
  if (s.includes('ongkir') || s.includes('transport') || s.includes('kurir')) return 'ongkir'
  if (s.includes('hotel')) return 'hotel'
  if (s.includes('migra') || s.includes('majoo')) return 'migrasi'
  return fallback
}

const getCell = (ws: XLSX.WorkSheet, r: number, c: number): XLSX.CellObject | undefined => {
  return ws[XLSX.utils.encode_cell({ r, c })] as XLSX.CellObject | undefined
}

const getCellText = (ws: XLSX.WorkSheet, r: number, c: number): string => {
  const cell = getCell(ws, r, c)
  if (!cell) return ''
  if (cell.w !== undefined && cell.w !== null && String(cell.w).trim() !== '') {
    return String(cell.w).replace(/\s+/g, ' ').trim()
  }
  if (cell.v === undefined || cell.v === null) return ''
  return String(cell.v).replace(/\s+/g, ' ').trim()
}

const detectPfHint = (title: string): 'pf' | null => {
  if (/\bpf\b/i.test(title) || /pawfect/i.test(title)) return 'pf'
  return null
}

const matchEmployee = (
  label: string,
  employees: CommissionEmployeeLite[]
): CommissionEmployeeLite | undefined => {
  const key = normalizeStaffName(label)
  return employees.find((e) => normalizeStaffName(e.name) === key)
}

export async function parseCommissionFile(
  file: File,
  options: {
    branchId: BranchId
    periodMonth: string
    employees: CommissionEmployeeLite[]
  }
): Promise<ImportParseResult> {
  const buf = await file.arrayBuffer()
  const wb = XLSX.read(new Uint8Array(buf), { type: 'array', cellFormula: true })
  const is1904 = Boolean(wb.Workbook?.WBProps?.date1904)
  const sheetName = wb.SheetNames[0]
  if (!sheetName) throw new Error('File Excel/CSV tidak memiliki sheet.')
  const ws = wb.Sheets[sheetName]
  if (!ws || !ws['!ref']) throw new Error('Sheet pertama kosong.')

  const range = XLSX.utils.decode_range(ws['!ref'])
  const baseFile = file.name.replace(/\.[^.]+$/, '')
  const sourceTag = `excel:${slugify(baseFile)}`

  // Deteksi apakah format horizontal multi-blok (seperti LIY.xlsx: TGL | HARGA | DISKON | HASIL)
  const blocks: {
    title: string
    headerRow: number
    colTgl: number
    colHarga: number
    colDiskon: number
    colHasil: number
  }[] = []

  for (let r = range.s.r; r <= range.e.r; r++) {
    for (let c = range.s.c; c <= range.e.c; c++) {
      const h = getCellText(ws, r, c).toUpperCase()
      if (h !== 'HARGA') continue
      const hasilH = getCellText(ws, r, c + 2).toUpperCase()
      if (hasilH !== 'HASIL') continue

      let title = ''
      if (r > range.s.r) {
        for (const tc of [c, c - 1, c + 1, c + 2]) {
          if (tc < range.s.c) continue
          const candidate = getCellText(ws, r - 1, tc)
          if (candidate) {
            title = candidate
            break
          }
        }
      }
      blocks.push({
        title: title || `BLOK_${r + 1}_${XLSX.utils.encode_col(c)}`,
        headerRow: r,
        colTgl: c - 1,
        colHarga: c,
        colDiskon: c + 1,
        colHasil: c + 2,
      })
    }
  }

  const rows: ImportPreviewRow[] = []
  const skipped: ImportSkippedInfo[] = []

  if (blocks.length > 0) {
    for (const b of blocks) {
      const nextBlock = blocks.find(
        (nb) => nb.colHarga === b.colHarga && nb.headerRow > b.headerRow
      )
      const endRow = nextBlock ? nextBlock.headerRow - 2 : range.e.r
      const pfHint = detectPfHint(b.title)
      const matched = matchEmployee(b.title, options.employees)
      const isAlphaBranch = options.branchId === 'alpha'
      const defaultSelected = !(isAlphaBranch && pfHint === 'pf')

      for (let r = b.headerRow + 1; r <= endRow; r++) {
        const cTgl = getCell(ws, r, b.colTgl)
        const cHar = getCell(ws, r, b.colHarga)
        const cDis = getCell(ws, r, b.colDiskon)
        const cHas = getCell(ws, r, b.colHasil)

        const tglRawText = getCellText(ws, r, b.colTgl)
        const harNum = parseFlexibleNumber(cHar?.v)
        const disNum = parseFlexibleNumber(cDis?.v)
        const hasNum = parseFlexibleNumber(cHas?.v)
        const formula = typeof cHas?.f === 'string' ? cHas.f.replace(/\s+/g, '') : ''

        if (/sum\(/i.test(formula) || /total|jumlah|grand/i.test(tglRawText)) {
          continue
        }

        const isEmptyPrice = harNum === null || harNum === 0
        const isEmptyHasil = hasNum === null || hasNum === 0

        if (!tglRawText && isEmptyPrice && isEmptyHasil) {
          continue
        }

        if (isEmptyPrice && isEmptyHasil) {
          skipped.push({
            block_title: b.title,
            row_num: r + 1,
            reason: `Tanggal "${tglRawText}" tanpa harga/hasil`,
          })
          continue
        }

        const entryDate = parseFlexibleDate(cTgl?.v ?? tglRawText, options.periodMonth, is1904)
        const hargaVal = harNum ?? 0
        const diskonVal = disNum ?? 0.05
        const hasilVal = hasNum ?? 0
        const expected = hargaVal > 0 ? Math.round(hargaVal * diskonVal) : null

        const anomalies: string[] = []
        let detectedRate: number | null = diskonVal > 0 && diskonVal <= 1 ? diskonVal * 100 : null

        if (formula) {
          const fm = formula.match(/([A-Z]+)(\d+)\*(\d+(?:[.,]\d+)?)(%?)/i)
          if (fm) {
            const refRow = Number(fm[2])
            const factorRaw = Number(fm[3].replace(',', '.'))
            const factor = fm[4] === '%' ? factorRaw / 100 : factorRaw
            if (refRow !== r + 1) {
              anomalies.push(`Salah rumus baris (${formula} di R${r + 1})`)
            }
            if (Number.isFinite(factor) && factor > 0 && Math.abs(factor - diskonVal) > 0.0001) {
              detectedRate = Math.round(factor * 10000) / 100
              anomalies.push(
                `Rate rumus ${detectedRate}% ≠ diskon ${Math.round(diskonVal * 10000) / 100}%`
              )
            }
          }
        }

        if (expected !== null && Math.abs(hasilVal - expected) > 1 && anomalies.length === 0) {
          anomalies.push(`Hasil Rp ${hasilVal.toLocaleString('id-ID')} ≠ Harga×Diskon Rp ${expected.toLocaleString('id-ID')}`)
        }

        if (pfHint === 'pf' && isAlphaBranch) {
          anomalies.push('Kode PF (cabang Pawfect) — default dilewati')
        }

        const importKey = `${sourceTag}:${options.branchId}:${options.periodMonth}:${slugify(sheetName)}:${slugify(b.title)}:r${r + 1}`
        const notesParts = [`Import ${file.name} (${b.title} R${r + 1})`]
        if (formula) notesParts.push(`rumus: =${formula}`)
        if (tglRawText && !entryDate) notesParts.push(`tgl: ${tglRawText}`)

        rows.push({
          uid: importKey,
          selected: defaultSelected,
          block_title: b.title,
          detected_branch_hint: pfHint,
          import_key: importKey,
          source: sourceTag,
          period_month: options.periodMonth,
          period_label: null,
          entry_date: entryDate,
          staff_label: matched?.name || b.title,
          staff_id: matched?.id || null,
          is_pool: false,
          category: 'grooming',
          item_count: 1,
          sales_amount: hargaVal > 0 ? hargaVal : null,
          commission_rate: detectedRate !== null ? Math.round(detectedRate * 100) / 100 : null,
          excel_rate: diskonVal > 0 && diskonVal <= 1 ? Math.round(diskonVal * 10000) / 100 : null,
          commission_amount: hasilVal,
          excel_commission_amount: hasilVal,
          recalc_commission_amount: expected,
          anomaly: anomalies.length > 0 ? anomalies.join(' • ') : null,
          notes: notesParts.join(' | '),
        })
      }
    }

    return {
      mode: 'horizontal_blocks',
      source_tag: sourceTag,
      sheet_name: sheetName,
      rows,
      skipped,
      block_titles: blocks.map((b) => b.title),
    }
  }

  // Fallback: format tabel standar / CSV (termasuk hasil export dari app ini)
  let headerRowIdx = -1
  const colMap: Record<string, number> = {}
  const findCol = (aliases: string[], headers: string[]) =>
    headers.findIndex((h) => aliases.some((a) => h === a || h.includes(a)))

  for (let r = range.s.r; r <= Math.min(range.s.r + 10, range.e.r); r++) {
    const headers: string[] = []
    for (let c = range.s.c; c <= range.e.c; c++) {
      headers.push(getCellText(ws, r, c).toLowerCase())
    }
    const staffIdx = findCol(
      ['nama staf', 'staff_label', 'nama karyawan', 'karyawan', 'groomer', 'nama', 'staff'],
      headers
    )
    const commIdx = findCol(
      ['komisi (rp)', 'commission_amount', 'total komisi', 'komisi', 'hasil'],
      headers
    )
    if (staffIdx >= 0 && commIdx >= 0) {
      headerRowIdx = r
      colMap.staff = staffIdx + range.s.c
      colMap.comm = commIdx + range.s.c
      const idxPeriod = findCol(['bulan', 'period_month'], headers)
      const idxPeriodLabel = findCol(['periode', 'period_label'], headers)
      const idxDate = findCol(['tanggal', 'entry_date', 'tgl'], headers)
      const idxCat = findCol(['kategori', 'category'], headers)
      const idxItem = findCol(['jumlah item', 'item_count', 'qty', 'item'], headers)
      const idxSales = findCol(['subtotal', 'omzet', 'harga', 'sales_amount'], headers)
      const idxRate = findCol(['rate', 'commission_rate', 'diskon', '%'], headers)
      const idxNotes = findCol(['keterangan', 'catatan', 'notes', 'deskripsi'], headers)
      const idxPool = findCol(['is_pool', 'pool'], headers)
      const idxSource = findCol(['sumber', 'source'], headers)
      if (idxPeriod >= 0) colMap.period = idxPeriod + range.s.c
      if (idxPeriodLabel >= 0) colMap.periodLabel = idxPeriodLabel + range.s.c
      if (idxDate >= 0) colMap.date = idxDate + range.s.c
      if (idxCat >= 0) colMap.cat = idxCat + range.s.c
      if (idxItem >= 0) colMap.item = idxItem + range.s.c
      if (idxSales >= 0) colMap.sales = idxSales + range.s.c
      if (idxRate >= 0) colMap.rate = idxRate + range.s.c
      if (idxNotes >= 0) colMap.notes = idxNotes + range.s.c
      if (idxPool >= 0) colMap.pool = idxPool + range.s.c
      if (idxSource >= 0) colMap.source = idxSource + range.s.c
      break
    }
  }

  if (headerRowIdx < 0) {
    throw new Error(
      'Format header tidak dikenali. Gunakan format multi-blok (TGL/HARGA/DISKON/HASIL) atau tabel standar berisi kolom Nama & Komisi.'
    )
  }

  const blockSet = new Set<string>()
  for (let r = headerRowIdx + 1; r <= range.e.r; r++) {
    const rawName = getCellText(ws, r, colMap.staff)
    if (!rawName || /^(total|grand total)/i.test(rawName)) continue

    // Lewati baris POS bila re-import CSV export app ini
    const rawSrc = colMap.source !== undefined ? getCellText(ws, r, colMap.source) : ''
    if (rawSrc && rawSrc.toLowerCase() === 'pos') {
      skipped.push({
        block_title: rawName,
        row_num: r + 1,
        reason: 'Baris sumber POS dilewati agar tidak dobel',
      })
      continue
    }

    const commVal = parseFlexibleNumber(getCell(ws, r, colMap.comm)?.v)
    if (commVal === null) {
      skipped.push({
        block_title: rawName,
        row_num: r + 1,
        reason: 'Nominal komisi kosong / bukan angka',
      })
      continue
    }

    const periodText = colMap.period !== undefined ? getCellText(ws, r, colMap.period) : ''
    const rowMonth = /^\d{4}-\d{2}$/.test(periodText) ? periodText : options.periodMonth
    const periodLabel =
      colMap.periodLabel !== undefined ? getCellText(ws, r, colMap.periodLabel) || null : null
    const entryDate =
      colMap.date !== undefined
        ? parseFlexibleDate(getCell(ws, r, colMap.date)?.v, rowMonth, is1904)
        : null
    const category =
      colMap.cat !== undefined
        ? parseCategory(getCellText(ws, r, colMap.cat), 'lainnya')
        : 'lainnya'
    const itemCountRaw =
      colMap.item !== undefined ? parseFlexibleNumber(getCell(ws, r, colMap.item)?.v) : null
    const itemCount = itemCountRaw !== null && itemCountRaw > 0 ? Math.round(itemCountRaw) : 1
    const salesRaw =
      colMap.sales !== undefined ? parseFlexibleNumber(getCell(ws, r, colMap.sales)?.v) : null
    const rateRaw =
      colMap.rate !== undefined ? parseFlexibleNumber(getCell(ws, r, colMap.rate)?.v) : null
    const rateVal =
      rateRaw === null ? null : rateRaw > 0 && rateRaw < 1 ? Math.round(rateRaw * 10000) / 100 : rateRaw
    const notesText =
      colMap.notes !== undefined ? getCellText(ws, r, colMap.notes) || null : `Import ${file.name}`
    const poolText = colMap.pool !== undefined ? getCellText(ws, r, colMap.pool).toLowerCase() : ''
    const isPool = ['true', '1', 'ya', 'yes', 'pool', 'akun pool'].includes(poolText)

    const pfHint = detectPfHint(rawName)
    const matched = isPool ? undefined : matchEmployee(rawName, options.employees)
    const isAlphaBranch = options.branchId === 'alpha'
    const defaultSelected = !(isAlphaBranch && pfHint === 'pf')
    const importKey = `${sourceTag}:${options.branchId}:${rowMonth}:${slugify(sheetName)}:${slugify(rawName)}:r${r + 1}`

    blockSet.add(rawName)
    rows.push({
      uid: importKey,
      selected: defaultSelected,
      block_title: rawName,
      detected_branch_hint: pfHint,
      import_key: importKey,
      source: sourceTag,
      period_month: rowMonth,
      period_label: periodLabel,
      entry_date: entryDate,
      staff_label: matched?.name || rawName,
      staff_id: matched?.id || null,
      is_pool: isPool,
      category,
      item_count: itemCount,
      sales_amount: salesRaw,
      commission_rate: rateVal,
      excel_rate: rateVal,
      commission_amount: commVal,
      excel_commission_amount: commVal,
      recalc_commission_amount:
        salesRaw !== null && rateVal !== null ? Math.round((salesRaw * rateVal) / 100) : null,
      anomaly:
        pfHint === 'pf' && isAlphaBranch ? 'Kode PF (cabang Pawfect) — default dilewati' : null,
      notes: notesText,
    })
  }

  return {
    mode: 'table',
    source_tag: sourceTag,
    sheet_name: sheetName,
    rows,
    skipped,
    block_titles: Array.from(blockSet),
  }
}

export function exportCommissionExcel(params: {
  branchId: BranchId
  branchName: string
  month: string
  rows: CommissionRow[]
  formatRole: (role: string) => string
  formatDateTime: (iso: string | null) => string
}) {
  const recapData = params.rows.map((r) => ({
    Outlet: params.branchName,
    Bulan: params.month,
    'Nama Staf': r.staff_name,
    Role: r.is_pool ? 'Akun Pool' : params.formatRole(r.staff_role),
    'Jumlah Item': r.total_count,
    'Omzet Tercatat (Rp)': r.total_sales,
    'Komisi POS (Rp)': r.pos_commission,
    'Manual / Import (Rp)': r.adj_commission,
    'Total Komisi (Rp)': r.total_commission,
  }))

  const detailData: Record<string, string | number | null>[] = []
  for (const r of params.rows) {
    for (const d of r.details) {
      detailData.push({
        Outlet: params.branchName,
        Bulan: params.month,
        Sumber: d.source === 'pos' ? 'POS' : d.source_code,
        'Nama Staf': r.staff_name,
        Pool: d.is_pool ? 'ya' : 'tidak',
        Role: r.is_pool ? 'Akun Pool' : params.formatRole(r.staff_role),
        Tanggal:
          d.source === 'pos'
            ? params.formatDateTime(d.paid_at)
            : d.entry_date || '',
        Periode: d.period_label || params.month,
        Kategori: d.category,
        Invoice: d.invoice_id ? `INV-${d.invoice_id.slice(0, 8).toUpperCase()}` : '',
        Pelanggan: d.source === 'pos' ? d.customer_name : '',
        Keterangan: d.description,
        'Jumlah Item': d.item_count,
        'Omzet / Subtotal (Rp)': d.subtotal ?? '',
        'Rate (%)': d.commission_rate ?? '',
        'Komisi (Rp)': d.commission_amount,
      })
    }
  }

  const wb = XLSX.utils.book_new()
  const wsRecap = XLSX.utils.json_to_sheet(recapData)
  const wsDetail = XLSX.utils.json_to_sheet(detailData)
  XLSX.utils.book_append_sheet(wb, wsRecap, 'Rekap Staf')
  XLSX.utils.book_append_sheet(wb, wsDetail, 'Rincian Transaksi')
  XLSX.writeFile(wb, `rekap-komisi-${params.branchId}-${params.month}.xlsx`)
}