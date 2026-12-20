import { computed, ref, type Ref } from 'vue'
import { supabase } from '@/lib/supabase'
import type {
  CommissionEmployeeLite,
  CommissionRow,
  PoolCommissionRow,
} from '@/types/commission'

const normalizeName = (val: string) =>
  (val || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase()

const formatSourceLabel = (source: string) => {
  const s = (source || '').trim().toLowerCase()
  if (s === 'majoo') return 'Migrasi Majoo'
  return source || 'Penyesuaian'
}

export function useCommissionRecap(options: {
  employees: Ref<CommissionEmployeeLite[]>
  month: Ref<string>
  getMonthRange: (month: string) => { startIso: string; endIso: string }
  formatRole: (role: string) => string
  formatDateTime: (iso: string | null) => string
  downloadCsv: (rows: (string | number)[][], filename: string) => void
}) {
  const rows = ref<CommissionRow[]>([])
  const poolRows = ref<PoolCommissionRow[]>([])
  const loading = ref(false)
  const errorMsg = ref('')

  const fetchRecap = async () => {
    if (!options.month.value) return
    loading.value = true
    errorMsg.value = ''
    try {
      const { startIso, endIso } = options.getMonthRange(options.month.value)

      const [posRes, adjRes] = await Promise.all([
        supabase
          .from('invoice_items')
          .select(
            'invoice_id, staff_id, description, subtotal, commission_rate, commission_amount, invoices!inner(status, paid_at, customer_name)'
          )
          .not('staff_id', 'is', null)
          .eq('invoices.status', 'paid')
          .gte('invoices.paid_at', startIso)
          .lt('invoices.paid_at', endIso),
        supabase
          .from('commission_adjustments')
          .select(
            'id, period_month, period_label, source, staff_id, staff_label, is_pool, item_count, sales_amount, commission_amount, notes'
          )
          .eq('period_month', options.month.value),
      ])

      if (posRes.error) throw posRes.error
      if (adjRes.error) throw adjRes.error

      const map = new Map<string, CommissionRow>()
      const getOrCreate = (
        key: string,
        name: string,
        role: string
      ): CommissionRow => {
        if (!map.has(key)) {
          map.set(key, {
            staff_id: key,
            staff_name: name,
            staff_role: role,
            pos_count: 0,
            pos_sales: 0,
            pos_commission: 0,
            adj_count: 0,
            adj_commission: 0,
            total_count: 0,
            total_commission: 0,
            details: [],
          })
        }
        return map.get(key)!
      }

      // 1. Transaksi lunas dari POS (invoice_items)
      ;(posRes.data ?? []).forEach((item: any, idx: number) => {
        const sid = item.staff_id as string
        const emp = options.employees.value.find((e) => e.id === sid)
        const inv = Array.isArray(item.invoices) ? item.invoices[0] : item.invoices
        const subtotal = Number(item.subtotal || 0)
        const commRate = Number(item.commission_rate || 0)
        const commAmt = Number(item.commission_amount || 0)

        const entry = getOrCreate(sid, emp?.name || 'Karyawan', emp?.role || '')
        entry.pos_count += 1
        entry.pos_sales += subtotal
        entry.pos_commission += commAmt
        entry.details.push({
          key: `pos-${item.invoice_id || 'inv'}-${idx}`,
          source: 'pos',
          source_label: 'POS',
          invoice_id: item.invoice_id || '',
          paid_at: inv?.paid_at || null,
          period_label: null,
          customer_name: inv?.customer_name || 'Walk-in Customer',
          description: item.description || '-',
          item_count: 1,
          subtotal,
          commission_rate: commRate,
          commission_amount: commAmt,
        })
      })

      // 2. Rekap historis terpisah (commission_adjustments)
      const nextPool: PoolCommissionRow[] = []
      ;(adjRes.data ?? []).forEach((adj: any) => {
        const itemCount = Number(adj.item_count || 0)
        const commAmt = Number(adj.commission_amount || 0)
        const label = String(adj.staff_label || '').trim() || 'Tanpa Nama'

        if (adj.is_pool) {
          nextPool.push({
            id: String(adj.id),
            label,
            source: String(adj.source || 'majoo'),
            period_label: adj.period_label || null,
            item_count: itemCount,
            commission_amount: commAmt,
            notes: adj.notes || null,
          })
          return
        }

        const matchedEmp =
          (adj.staff_id
            ? options.employees.value.find((e) => e.id === adj.staff_id)
            : undefined) ??
          options.employees.value.find(
            (e) => normalizeName(e.name) === normalizeName(label)
          )

        const key = matchedEmp?.id || adj.staff_id || `adj:${normalizeName(label)}`
        const entry = getOrCreate(
          key,
          matchedEmp?.name || label,
          matchedEmp?.role || ''
        )
        const salesVal =
          adj.sales_amount !== null && adj.sales_amount !== undefined
            ? Number(adj.sales_amount)
            : null

        entry.adj_count += itemCount
        entry.adj_commission += commAmt
        entry.details.push({
          key: `adj-${adj.id}`,
          source: 'adjustment',
          source_label: formatSourceLabel(String(adj.source || 'majoo')),
          invoice_id: '',
          paid_at: null,
          period_label: adj.period_label || options.month.value,
          customer_name: '-',
          description: adj.notes || 'Rekap komisi historis',
          item_count: itemCount,
          subtotal: salesVal,
          commission_rate: null,
          commission_amount: commAmt,
        })
      })

      for (const entry of map.values()) {
        entry.total_count = entry.pos_count + entry.adj_count
        entry.total_commission = entry.pos_commission + entry.adj_commission
        entry.details.sort((a, b) => {
          if (a.source !== b.source) return a.source === 'pos' ? -1 : 1
          return (b.paid_at || '').localeCompare(a.paid_at || '')
        })
      }

      rows.value = Array.from(map.values()).sort(
        (a, b) =>
          b.total_commission - a.total_commission ||
          a.staff_name.localeCompare(b.staff_name)
      )
      poolRows.value = nextPool.sort(
        (a, b) =>
          b.commission_amount - a.commission_amount ||
          a.label.localeCompare(b.label)
      )
    } catch (err: any) {
      errorMsg.value = err?.message || 'Gagal memuat rekap komisi'
      rows.value = []
      poolRows.value = []
    } finally {
      loading.value = false
    }
  }

  const totalStaffItems = computed(() =>
    rows.value.reduce((s, r) => s + r.total_count, 0)
  )
  const totalPosSales = computed(() =>
    rows.value.reduce((s, r) => s + r.pos_sales, 0)
  )
  const totalPosCommission = computed(() =>
    rows.value.reduce((s, r) => s + r.pos_commission, 0)
  )
  const totalAdjCommission = computed(() =>
    rows.value.reduce((s, r) => s + r.adj_commission, 0)
  )
  const totalStaffCommission = computed(() =>
    rows.value.reduce((s, r) => s + r.total_commission, 0)
  )
  const totalPoolItems = computed(() =>
    poolRows.value.reduce((s, p) => s + p.item_count, 0)
  )
  const totalPoolCommission = computed(() =>
    poolRows.value.reduce((s, p) => s + p.commission_amount, 0)
  )
  const grandTotalItems = computed(
    () => totalStaffItems.value + totalPoolItems.value
  )
  const grandTotalCommission = computed(
    () => totalStaffCommission.value + totalPoolCommission.value
  )

  const exportCsv = () => {
    const csvRows: (string | number)[][] = [
      [
        'Bulan',
        'Sumber',
        'Nama Staf / Pool',
        'Role',
        'Tanggal / Periode',
        'Invoice',
        'Pelanggan',
        'Keterangan / Item',
        'Jumlah Item',
        'Subtotal / Omzet (Rp)',
        'Rate (%)',
        'Komisi (Rp)',
      ],
    ]

    for (const r of rows.value) {
      for (const d of r.details) {
        csvRows.push([
          options.month.value,
          d.source_label,
          r.staff_name,
          options.formatRole(r.staff_role),
          d.source === 'pos'
            ? options.formatDateTime(d.paid_at)
            : d.period_label || options.month.value,
          d.invoice_id ? `INV-${d.invoice_id.slice(0, 8).toUpperCase()}` : '-',
          d.customer_name,
          d.description,
          d.item_count,
          d.subtotal ?? '',
          d.commission_rate ?? '',
          d.commission_amount,
        ])
      }
    }

    for (const p of poolRows.value) {
      csvRows.push([
        options.month.value,
        `${formatSourceLabel(p.source)} (Pool)`,
        p.label,
        'Akun Pool',
        p.period_label || options.month.value,
        '-',
        '-',
        p.notes || 'Akun pool historis',
        p.item_count,
        '',
        '',
        p.commission_amount,
      ])
    }

    options.downloadCsv(csvRows, `rekap-komisi-${options.month.value}.csv`)
  }

  return {
    rows,
    poolRows,
    loading,
    errorMsg,
    totalStaffItems,
    totalPosSales,
    totalPosCommission,
    totalAdjCommission,
    totalStaffCommission,
    totalPoolItems,
    totalPoolCommission,
    grandTotalItems,
    grandTotalCommission,
    fetchRecap,
    exportCsv,
  }
}