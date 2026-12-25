import type {
  BranchId,
  CommissionEmployeeLite,
  CommissionRow,
} from '@/types/commission'
import { normalizeStaffName } from '@/utils/commissionExcel'

export interface CommissionCategorySummary {
  code: string
  label: string
  count: number
  sales: number
  amount: number
  sharePct: number
}

export const formatSourceLabel = (source: string) => {
  const s = (source || '').trim().toLowerCase()
  if (s === 'pos') return 'POS Kasir'
  if (s === 'pos_manual') return 'POS Manual'
  if (s === 'majoo') return 'Migrasi Majoo'
  if (s === 'manual') return 'Manual Admin'
  if (s.startsWith('excel:')) return `Excel (${s.slice(6)})`
  return source || 'Penyesuaian'
}

export function buildCommissionRows(params: {
  branchId: BranchId
  periodKey: string
  periodLabel: string
  employees: CommissionEmployeeLite[]
  posData: any[]
  adjData: any[]
}): {
  rows: CommissionRow[]
  staffCategoryTotals: Record<string, Record<string, number>>
} {
  const { branchId, periodLabel, employees, posData, adjData } = params
  const map = new Map<string, CommissionRow>()
  const catTotals: Record<string, Record<string, number>> = {}

  const addCatTotal = (staffKey: string, catCode: string, amt: number) => {
    if (!catTotals[staffKey]) catTotals[staffKey] = {}
    const code = (catCode || 'lainnya').trim().toLowerCase()
    catTotals[staffKey][code] = (catTotals[staffKey][code] ?? 0) + amt
  }

  const getOrCreate = (
    key: string,
    name: string,
    role: string,
    isPool: boolean
  ): CommissionRow => {
    if (!map.has(key)) {
      map.set(key, {
        staff_id: key,
        staff_name: name,
        staff_role: role,
        is_pool: isPool,
        pos_count: 0,
        pos_sales: 0,
        pos_commission: 0,
        adj_count: 0,
        adj_sales: 0,
        adj_commission: 0,
        total_count: 0,
        total_sales: 0,
        total_commission: 0,
        details: [],
      })
    }
    return map.get(key)!
  }

  posData.forEach((item: any, idx: number) => {
    const sid = item.staff_id as string
    const emp = employees.find((e) => e.id === sid)
    const inv = Array.isArray(item.invoices) ? item.invoices[0] : item.invoices
    const subtotal = Number(item.subtotal || 0)
    const commRate = Number(item.commission_rate || 0)
    const commAmt = Number(item.commission_amount || 0)

    const entry = getOrCreate(sid, emp?.name || 'Karyawan', emp?.role || '', false)
    entry.pos_count += 1
    entry.pos_sales += subtotal
    entry.pos_commission += commAmt
    addCatTotal(sid, 'pos', commAmt)

    entry.details.push({
      key: `pos-${item.invoice_id || 'inv'}-${idx}`,
      id: null,
      editable: false,
      branch_id: branchId,
      source: 'pos',
      source_code: 'pos',
      source_label: 'POS Kasir',
      invoice_id: item.invoice_id || '',
      paid_at: inv?.paid_at || null,
      entry_date: inv?.paid_at ? String(inv.paid_at).slice(0, 10) : null,
      period_label: periodLabel,
      category: 'pos',
      is_pool: false,
      customer_name: inv?.customer_name || 'Walk-in Customer',
      description: item.description || '-',
      notes: null,
      item_count: 1,
      subtotal,
      commission_rate: commRate,
      commission_amount: commAmt,
    })
  })

  adjData.forEach((adj: any) => {
    const label = String(adj.staff_label || '').trim() || 'Tanpa Nama'
    const isPool = Boolean(adj.is_pool)
    const itemCount = Number(adj.item_count || 0)
    const commAmt = Number(adj.commission_amount || 0)
    const salesVal =
      adj.sales_amount !== null && adj.sales_amount !== undefined
        ? Number(adj.sales_amount)
        : null
    const rateVal =
      adj.commission_rate !== null && adj.commission_rate !== undefined
        ? Number(adj.commission_rate)
        : null

    const matchedEmp = !isPool
      ? (adj.staff_id
          ? employees.find((e) => e.id === adj.staff_id)
          : undefined) ??
        employees.find(
          (e) => normalizeStaffName(e.name) === normalizeStaffName(label)
        )
      : undefined

    const key = isPool
      ? `pool:${normalizeStaffName(label)}`
      : matchedEmp?.id || adj.staff_id || `adj:${normalizeStaffName(label)}`

    const category = String(adj.category || 'lainnya').trim().toLowerCase()
    const sourceCode = String(adj.source || 'manual')

    const entry = getOrCreate(
      key,
      matchedEmp?.name || label,
      matchedEmp?.role || '',
      isPool
    )
    entry.adj_count += itemCount
    entry.adj_sales += salesVal ?? 0
    entry.adj_commission += commAmt
    addCatTotal(key, category, commAmt)

    entry.details.push({
      key: `adj-${adj.id}`,
      id: String(adj.id),
      editable: true,
      branch_id: (adj.branch_id || branchId) as BranchId,
      source: 'adjustment',
      source_code: sourceCode,
      source_label: formatSourceLabel(sourceCode),
      invoice_id: '',
      paid_at: null,
      entry_date: adj.entry_date || null,
      period_label: adj.period_label || periodLabel,
      category,
      is_pool: isPool,
      customer_name: '-',
      description: adj.notes || formatSourceLabel(sourceCode),
      notes: adj.notes || null,
      item_count: itemCount,
      subtotal: salesVal,
      commission_rate: rateVal,
      commission_amount: commAmt,
    })
  })

  for (const entry of map.values()) {
    entry.total_count = entry.pos_count + entry.adj_count
    entry.total_sales = entry.pos_sales + entry.adj_sales
    entry.total_commission = entry.pos_commission + entry.adj_commission
    entry.details.sort((a, b) => {
      const da = a.entry_date || (a.paid_at ? a.paid_at.slice(0, 10) : '')
      const db = b.entry_date || (b.paid_at ? b.paid_at.slice(0, 10) : '')
      if (da !== db) return db.localeCompare(da)
      return a.source.localeCompare(b.source)
    })
  }

  const rows = Array.from(map.values()).sort((a, b) => {
    if (a.is_pool !== b.is_pool) return a.is_pool ? 1 : -1
    return (
      b.total_commission - a.total_commission ||
      a.staff_name.localeCompare(b.staff_name)
    )
  })

  return { rows, staffCategoryTotals: catTotals }
}

export function buildCategorySummary(
  rows: CommissionRow[],
  getCategoryLabel: (code: string) => string
): CommissionCategorySummary[] {
  const map = new Map<string, { code: string; label: string; count: number; sales: number; amount: number }>()
  let grandTotal = 0

  for (const r of rows) {
    for (const d of r.details) {
      const code = d.source === 'pos' ? 'pos' : (d.category || 'lainnya').toLowerCase()
      const label = code === 'pos' ? 'POS Kasir' : getCategoryLabel(code)
      if (!map.has(code)) {
        map.set(code, { code, label, count: 0, sales: 0, amount: 0 })
      }
      const entry = map.get(code)!
      entry.count += d.item_count
      entry.sales += d.subtotal ?? 0
      entry.amount += d.commission_amount
      grandTotal += d.commission_amount
    }
  }

  return Array.from(map.values())
    .map((item) => ({
      ...item,
      sharePct: grandTotal > 0 ? Math.round((item.amount / grandTotal) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.amount - a.amount || a.label.localeCompare(b.label))
}