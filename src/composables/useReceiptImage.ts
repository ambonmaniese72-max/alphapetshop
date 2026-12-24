import type { CompletedInvoice } from '@/components/billing/ReceiptModal.vue'
import { getBranchReceiptHeader } from '@/lib/branchReceipt'
import { getAlphaNative } from '@/lib/nativeBtPrint'

const formatIDR = (val: number) =>
  new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(val || 0)

export function useReceiptImage() {
  const renderReceiptCanvas = (invoice: CompletedInvoice): HTMLCanvasElement => {
    const header = getBranchReceiptHeader(invoice.branch_id)
    const width = 460
    const padding = 28
    const lineHeight = 22
    const itemsHeight = Math.max(1, invoice.items.length) * 38
    const height = 270 + itemsHeight + (invoice.discount_total > 0 ? 24 : 0) + (invoice.payment_method === 'cash' ? 44 : 0)

    const canvas = document.createElement('canvas')
    const scale = 2
    canvas.width = width * scale
    canvas.height = height * scale

    const ctx = canvas.getContext('2d')!
    ctx.scale(scale, scale)

    // Background putih bersih
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, width, height)

    // Garis aksen biru atas
    ctx.fillStyle = '#0284c7'
    ctx.fillRect(0, 0, width, 6)

    let y = 38

    // Header Toko
    ctx.fillStyle = '#0f172a'
    ctx.font = 'bold 18px system-ui, -apple-system, sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText(header.title, width / 2, y)
    y += 18

    ctx.fillStyle = '#64748b'
    ctx.font = '12px system-ui, -apple-system, sans-serif'
    ctx.fillText(header.addressLine, width / 2, y)
    y += 22

    // Garis pemisah putus-putus
    const drawDivider = () => {
      ctx.save()
      ctx.setLineDash([4, 4])
      ctx.strokeStyle = '#cbd5e1'
      ctx.beginPath()
      ctx.moveTo(padding, y)
      ctx.lineTo(width - padding, y)
      ctx.stroke()
      ctx.restore()
      y += 18
    }

    drawDivider()

    // Info Invoice
    const invNo = `INV-${invoice.id.slice(0, 8).toUpperCase()}`
    const paidAt = new Date(invoice.paid_at).toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })

    const drawRow = (left: string, right: string, bold = false, color = '#0f172a') => {
      ctx.fillStyle = bold ? color : '#475569'
      ctx.font = `${bold ? 'bold ' : ''}12px system-ui, -apple-system, sans-serif`
      ctx.textAlign = 'left'
      ctx.fillText(left, padding, y)
      ctx.fillStyle = color
      ctx.textAlign = 'right'
      ctx.fillText(right, width - padding, y)
      y += lineHeight
    }

    drawRow('No. Invoice', invNo, true)
    drawRow('Tanggal', paidAt)
    drawRow('Pelanggan', invoice.customer_name || 'Walk-in Customer')
    drawRow('Pembayaran', (invoice.payment_method || '-').toUpperCase())
    y += 2
    drawDivider()

    // Daftar Item
    for (const item of invoice.items) {
      ctx.fillStyle = '#0f172a'
      ctx.font = 'bold 12px system-ui, -apple-system, sans-serif'
      ctx.textAlign = 'left'
      const title = item.description.length > 36 ? item.description.slice(0, 36) + '...' : item.description
      ctx.fillText(title, padding, y)
      y += 16

      ctx.fillStyle = '#64748b'
      ctx.font = '11px system-ui, -apple-system, sans-serif'
      ctx.textAlign = 'left'
      ctx.fillText(`${item.qty} x ${formatIDR(item.unit_price)}`, padding, y)

      ctx.fillStyle = '#0f172a'
      ctx.font = '12px system-ui, -apple-system, sans-serif'
      ctx.textAlign = 'right'
      ctx.fillText(formatIDR(item.subtotal), width - padding, y)
      y += 22
    }

    drawDivider()

    // Ringkasan Total
    drawRow('Subtotal', formatIDR(invoice.subtotal))
    if (invoice.discount_total > 0) {
      drawRow('Diskon', `-${formatIDR(invoice.discount_total)}`, false, '#b45309')
    }
    y += 2
    drawRow('TOTAL', formatIDR(invoice.total), true, '#0284c7')

    if (invoice.payment_method === 'cash') {
      drawRow('Diterima', formatIDR(invoice.received))
      drawRow('Kembalian', formatIDR(invoice.change))
    }

    y += 12
    ctx.fillStyle = '#94a3b8'
    ctx.font = '11px system-ui, -apple-system, sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText('Terima kasih atas kunjungan Anda!', width / 2, y)

    return canvas
  }

  const getReceiptBase64 = (invoice: CompletedInvoice): string => {
    const canvas = renderReceiptCanvas(invoice)
    return canvas.toDataURL('image/png').split(',')[1] || ''
  }

  const getReceiptBlob = (invoice: CompletedInvoice): Promise<Blob> => {
    return new Promise((resolve, reject) => {
      const canvas = renderReceiptCanvas(invoice)
      canvas.toBlob((blob) => {
        if (blob) resolve(blob)
        else reject(new Error('Gagal membuat gambar struk'))
      }, 'image/png')
    })
  }

  const downloadReceiptImage = async (invoice: CompletedInvoice): Promise<'native' | 'web'> => {
    const fileName = `INV-${invoice.id.slice(0, 8).toUpperCase()}.png`
    const native = getAlphaNative()
    if (native) {
      const base64 = getReceiptBase64(invoice)
      await native.saveFile({ fileName, mimeType: 'image/png', base64 })
      return 'native'
    }

    const blob = await getReceiptBlob(invoice)
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = fileName
    a.click()
    URL.revokeObjectURL(url)
    return 'web'
  }

  const shareReceiptImageToWhatsApp = async (invoice: CompletedInvoice): Promise<'shared' | 'copied'> => {
    const header = getBranchReceiptHeader(invoice.branch_id)
    const fileName = `INV-${invoice.id.slice(0, 8).toUpperCase()}.png`
    const caption = `Struk pembayaran ${header.name} (${fileName}) - Total ${formatIDR(invoice.total)}. Terima kasih!`

    const native = getAlphaNative()
    if (native) {
      const base64 = getReceiptBase64(invoice)
      await native.shareFile({ fileName, mimeType: 'image/png', base64, text: caption, title: fileName })
      return 'shared'
    }

    const blob = await getReceiptBlob(invoice)
    const file = new File([blob], fileName, { type: 'image/png' })

    // HP / Browser yang mendukung share file langsung ke WhatsApp
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: fileName, text: caption })
      return 'shared'
    }

    // Desktop fallback: copy gambar ke clipboard + buka WhatsApp Web
    if (navigator.clipboard && typeof ClipboardItem !== 'undefined') {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
    } else {
      await downloadReceiptImage(invoice)
    }

    const rawPhone = (invoice.customer_phone || '').replace(/\D/g, '')
    const waPhone = rawPhone.startsWith('0') ? '62' + rawPhone.slice(1) : rawPhone
    const waUrl = waPhone
      ? `https://wa.me/${waPhone}?text=${encodeURIComponent(caption)}`
      : `https://wa.me/?text=${encodeURIComponent(caption)}`
    window.open(waUrl, '_blank', 'noopener,noreferrer')
    return 'copied'
  }

  return {
    downloadReceiptImage,
    shareReceiptImageToWhatsApp,
  }
}