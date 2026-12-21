import type { ClinicMedicine, RetailProduct, ServiceItem } from '@/types/database'

export const formatIDR = (val: number) =>
  new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(val)

export function exportProductsCsv(params: {
  tab: 'retail' | 'medicine' | 'service'
  branchId: string
  retailItems: RetailProduct[]
  medicineItems: ClinicMedicine[]
  serviceItems: ServiceItem[]
}) {
  let headers: string[] = []
  let rows: string[][] = []

  if (params.tab === 'retail') {
    headers = [
      'SKU',
      'Barcode',
      'Nama',
      'Kategori',
      'Stok',
      'Min Stok',
      'Satuan',
      'Harga Modal',
      'Harga Jual',
    ]
    rows = params.retailItems.map((p) => [
      p.sku ?? '',
      (p as any).barcode ?? '',
      p.name,
      p.category,
      String(p.current_stock),
      String(p.min_stock),
      p.unit,
      String(p.cost_price),
      String(p.selling_price),
    ])
  } else if (params.tab === 'medicine') {
    headers = [
      'Barcode',
      'Nama',
      'Stok',
      'Min Stok',
      'Satuan',
      'Harga Satuan',
      'Expired',
    ]
    rows = params.medicineItems.map((m) => [
      (m as any).barcode ?? '',
      m.name,
      String(m.current_stock),
      String(m.min_stock),
      m.base_unit,
      String(m.unit_price),
      m.expiry_date ?? '',
    ])
  } else {
    headers = ['Nama', 'Kategori', 'Harga']
    rows = params.serviceItems.map((s) => [s.name, s.category, String(s.price)])
  }

  const csv = [headers, ...rows]
    .map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))
    .join('\n')

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${params.branchId}-${params.tab}-${new Date().toISOString().slice(0, 10)}.csv`
  a.click()
  URL.revokeObjectURL(url)
}