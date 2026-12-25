import type { CompletedInvoice } from '@/components/billing/ReceiptModal.vue'
import type { ReceiptData } from '@/composables/useReceiptPdf'
import { getBranchReceiptHeader } from '@/lib/branchReceipt'

export interface InvoicePaymentMeta {
  isDeposit: boolean
  isSettlement: boolean
  paidBefore: number
  payAmount: number
  remainingBalance: number
}

export const formatReceiptIDR = (val: number) =>
  new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(val || 0)

export const getInvoicePaymentMeta = (inv: CompletedInvoice | null): InvoicePaymentMeta => {
  if (!inv) {
    return {
      isDeposit: false,
      isSettlement: false,
      paidBefore: 0,
      payAmount: 0,
      remainingBalance: 0,
    }
  }
  const isDeposit = inv.payment_mode === 'deposit' || (inv.remaining_balance ?? 0) > 0
  const isSettlement = !isDeposit && inv.payment_mode === 'settlement'
  const paidBefore = Math.max(0, Number(inv.paid_before ?? 0))
  const payAmount =
    typeof inv.payment_amount === 'number'
      ? inv.payment_amount
      : isDeposit
        ? Math.min(inv.total, inv.received)
        : inv.total
  const remainingBalance = Math.max(0, Number(inv.remaining_balance ?? 0))
  return { isDeposit, isSettlement, paidBefore, payAmount, remainingBalance }
}

const normalizeWaPhone = (phone?: string) => {
  const digits = (phone || '').replace(/\D/g, '')
  if (!digits) return ''
  if (digits.startsWith('0')) return `62${digits.slice(1)}`
  if (digits.startsWith('8')) return `62${digits}`
  return digits
}

export const toReceiptData = (inv: CompletedInvoice): ReceiptData => ({
  branchId: inv.branch_id,
  invoiceNumber: `INV-${inv.id.slice(0, 8).toUpperCase()}`,
  date: new Date(inv.paid_at).toLocaleString('id-ID'),
  customerName: inv.customer_name,
  customerPhone: inv.customer_phone,
  items: inv.items.map((item) => ({
    name: item.description,
    qty: item.qty,
    unit: item.unit,
    price: item.unit_price,
  })),
  subtotal: inv.subtotal,
  discountTotal: inv.discount_total,
  total: inv.total,
  paymentMethod: inv.payment_method.toUpperCase(),
  amountPaid: inv.payment_method === 'cash' ? inv.received : (inv.payment_amount ?? inv.total),
  change: inv.change,
})

export const buildDpWhatsAppUrl = (inv: CompletedInvoice): string => {
  const header = getBranchReceiptHeader(inv.branch_id)
  const meta = getInvoicePaymentMeta(inv)
  const invNo = `INV-${inv.id.slice(0, 8).toUpperCase()}`
  const dateStr = new Date(inv.paid_at).toLocaleString('id-ID')
  const title = meta.isDeposit ? 'STRUK DP / DEPOSIT' : 'STRUK PELUNASAN'
  const lines = [
    `*${header.title}*`,
    header.addressLine,
    `--------------------------------`,
    `*${title}*`,
    `No. Nota: ${invNo}`,
    `Tanggal: ${dateStr}`,
    `Pelanggan: ${inv.customer_name}`,
    `--------------------------------`,
    ...inv.items.map((it) => `- ${it.description} (${it.qty} ${it.unit}) - ${formatReceiptIDR(it.subtotal)}`),
    `--------------------------------`,
    ...(inv.discount_total > 0
      ? [`Subtotal: ${formatReceiptIDR(inv.subtotal)}`, `Diskon: -${formatReceiptIDR(inv.discount_total)}`]
      : []),
    `*Total Tagihan: ${formatReceiptIDR(inv.total)}*`,
    ...(meta.paidBefore > 0 ? [`DP Sebelumnya: ${formatReceiptIDR(meta.paidBefore)}`] : []),
    `${meta.isDeposit ? 'DP Dibayar' : 'Pelunasan'} (${inv.payment_method.toUpperCase()}): ${formatReceiptIDR(meta.payAmount)}`,
    ...(inv.payment_method === 'cash' && inv.change > 0
      ? [`Diterima: ${formatReceiptIDR(inv.received)}`, `Kembalian: ${formatReceiptIDR(inv.change)}`]
      : []),
    meta.isDeposit ? `*SISA TAGIHAN: ${formatReceiptIDR(meta.remainingBalance)}*` : `*STATUS: LUNAS*`,
    ...(inv.notes ? [`Catatan: ${inv.notes}`] : []),
    `--------------------------------`,
    meta.isDeposit
      ? `Simpan pesan ini sebagai bukti DP untuk pelunasan.`
      : `Terima kasih telah berkunjung ke ${header.name}.`,
  ]
  const waPhone = normalizeWaPhone(inv.customer_phone)
  const text = encodeURIComponent(lines.join('\n'))
  return waPhone ? `https://wa.me/${waPhone}?text=${text}` : `https://wa.me/?text=${text}`
}