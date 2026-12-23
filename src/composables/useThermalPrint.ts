import type { CompletedInvoice } from '@/components/billing/ReceiptModal.vue'
import { getBranchReceiptHeader } from '@/lib/branchReceipt'
import { getCachedBranchLogo } from '@/lib/thermalLogo'
import { isAndroidDevice, sendToRawBt } from '@/lib/escposReceipt'

const PRINT_ROOT_ID = 'alpha-thermal-print-root'
const PRINT_STYLE_ID = 'alpha-thermal-print-style'

const formatIDR = (val: number) =>
  new Intl.NumberFormat('id-ID', {
    maximumFractionDigits: 0,
  }).format(val || 0)

const escapeHtml = (str: string) => {
  const div = document.createElement('div')
  div.textContent = String(str ?? '')
  return div.innerHTML
}

const ensurePrintStyle = () => {
  if (document.getElementById(PRINT_STYLE_ID)) return
  const style = document.createElement('style')
  style.id = PRINT_STYLE_ID
  style.textContent = `
    #${PRINT_ROOT_ID} {
      display: none;
    }
    @media print {
      @page {
        size: 58mm auto;
        margin: 0;
      }
      html, body {
        display: block !important;
        position: static !important;
        overflow: visible !important;
        height: auto !important;
        min-height: 0 !important;
        margin: 0 !important;
        padding: 0 !important;
        background: #ffffff !important;
        color: #000000 !important;
        width: 58mm !important;
      }
      body > *:not(#${PRINT_ROOT_ID}) {
        display: none !important;
      }
      #${PRINT_ROOT_ID} {
        display: block !important;
        visibility: visible !important;
        opacity: 1 !important;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
        width: 58mm !important;
        max-width: 58mm !important;
        padding: 2mm 3mm 6mm !important;
        margin: 0 !important;
        box-sizing: border-box !important;
        font-family: 'Courier New', Courier, monospace !important;
        font-size: 11px !important;
        line-height: 1.35 !important;
        color: #000000 !important;
        background: #ffffff !important;
      }
      #${PRINT_ROOT_ID} * {
        box-sizing: border-box !important;
        color: #000000 !important;
      }
      #${PRINT_ROOT_ID} .tp-center { text-align: center; }
      #${PRINT_ROOT_ID} .tp-logo { display: block; max-width: 28mm; max-height: 24mm; margin: 0 auto 4px; object-fit: contain; filter: grayscale(100%) contrast(130%); }
      #${PRINT_ROOT_ID} .tp-title { font-size: 14px; font-weight: bold; margin-bottom: 2px; }
      #${PRINT_ROOT_ID} .tp-badge { font-size: 11px; font-weight: bold; margin-top: 3px; }
      #${PRINT_ROOT_ID} .tp-divider { border-top: 1px dashed #000; margin: 5px 0; }
      #${PRINT_ROOT_ID} .tp-row { display: flex; justify-content: space-between; gap: 6px; }
      #${PRINT_ROOT_ID} .tp-meta .tp-row span:first-child { width: 58px; flex-shrink: 0; }
      #${PRINT_ROOT_ID} .tp-meta .tp-row span:last-child { text-align: left; flex: 1; }
      #${PRINT_ROOT_ID} .tp-item { margin-bottom: 4px; }
      #${PRINT_ROOT_ID} .tp-item-name { font-weight: bold; word-break: break-word; }
      #${PRINT_ROOT_ID} .tp-total { font-size: 12px; font-weight: bold; }
      #${PRINT_ROOT_ID} .tp-footer { margin-top: 8px; font-size: 10px; text-align: center; }
    }
  `
  document.head.appendChild(style)
}

export function useThermalPrint() {
  if (typeof document !== 'undefined' && document.head) ensurePrintStyle()

  const printBrowser58mm = (invoice: CompletedInvoice, cashierName = 'kasir') => {
    ensurePrintStyle()

    let root = document.getElementById(PRINT_ROOT_ID)
    if (!root) {
      root = document.createElement('div')
      root.id = PRINT_ROOT_ID
      document.body.appendChild(root)
    }

    const header = getBranchReceiptHeader(invoice.branch_id)
    const logoSrc = getCachedBranchLogo(header.logoUrl)?.previewUrl || (header.stripBlackBg ? '' : header.logoUrl)
    const invNo = `INV-${invoice.id.slice(0, 8).toUpperCase()}`
    const paidAt = new Date(invoice.paid_at).toLocaleString('id-ID', {
      day: '2-digit',
      month: '2-digit',
      year: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })

    const isDeposit = invoice.payment_mode === 'deposit' || (invoice.remaining_balance ?? 0) > 0
    const isSettlement = !isDeposit && invoice.payment_mode === 'settlement'
    const paidBefore = Math.max(0, Number(invoice.paid_before ?? 0))
    const payAmount =
      typeof invoice.payment_amount === 'number'
        ? invoice.payment_amount
        : isDeposit
          ? Math.min(invoice.total, invoice.received)
          : invoice.total
    const remaining = Math.max(0, Number(invoice.remaining_balance ?? 0))

    const items = invoice.items || []
    const itemsHtml = items
      .map(
        (item) => `
        <div class="tp-item">
          <div class="tp-item-name">${escapeHtml(item.description)}</div>
          <div class="tp-row">
            <span>${item.qty}x @${formatIDR(item.unit_price)}</span>
            <span>${formatIDR(item.subtotal)}</span>
          </div>
        </div>`
      )
      .join('')

    const paymentLabel = escapeHtml((invoice.payment_method || '-').toUpperCase())
    const customerLabel = escapeHtml(invoice.customer_name || 'Walk-in')
    const cashierLabel = escapeHtml(cashierName || invoice.cashier_name || 'kasir')

    const headerBadge = isDeposit
      ? `<div class="tp-badge">** STRUK DP / DEPOSIT **</div>`
      : isSettlement
        ? `<div class="tp-badge">** STRUK PELUNASAN **</div>`
        : ''

    let paymentBlockHtml = ''
    if (isDeposit) {
      paymentBlockHtml = `
        ${paidBefore > 0 ? `<div class="tp-row"><span>DP Sebelumnya</span><span>${formatIDR(paidBefore)}</span></div>` : ''}
        <div class="tp-row"><span>DP (${paymentLabel})</span><span>${formatIDR(payAmount)}</span></div>
        ${
          invoice.payment_method === 'cash'
            ? `<div class="tp-row"><span>Diterima</span><span>${formatIDR(invoice.received)}</span></div>
               <div class="tp-row"><span>Kembalian</span><span>${formatIDR(invoice.change)}</span></div>`
            : ''
        }
        <div class="tp-divider"></div>
        <div class="tp-row tp-total"><span>SISA TAGIHAN</span><span>${formatIDR(remaining)}</span></div>
      `
    } else if (isSettlement) {
      paymentBlockHtml = `
        <div class="tp-row"><span>DP Sebelumnya</span><span>${formatIDR(paidBefore)}</span></div>
        <div class="tp-row"><span>Lunas (${paymentLabel})</span><span>${formatIDR(payAmount)}</span></div>
        ${
          invoice.payment_method === 'cash'
            ? `<div class="tp-row"><span>Diterima</span><span>${formatIDR(invoice.received)}</span></div>
               <div class="tp-row"><span>Kembalian</span><span>${formatIDR(invoice.change)}</span></div>`
            : ''
        }
      `
    } else {
      paymentBlockHtml = `
        <div class="tp-row">
          <span>${paymentLabel}</span>
          <span>${formatIDR(invoice.payment_method === 'cash' ? invoice.received : invoice.total)}</span>
        </div>
        ${
          invoice.payment_method === 'cash'
            ? `<div class="tp-row"><span>Kembalian</span><span>${formatIDR(invoice.change)}</span></div>`
            : ''
        }
      `
    }

    const notesHtml = invoice.notes
      ? `<div class="tp-divider"></div><div style="font-size:10px;word-break:break-word;">Catatan: ${escapeHtml(invoice.notes)}</div>`
      : ''

    const footerStatusHtml = isDeposit
      ? `<div>Simpan struk ini untuk</div>
         <div>pelunasan tagihan</div>
         <div style="margin-top:4px;">DP ${escapeHtml(paidAt)}</div>`
      : `<div>Barang yang sudah dibeli tidak</div>
         <div>dapat dikembalikan</div>
         <div style="margin-top:4px;">LUNAS ${escapeHtml(paidAt)}</div>`

    root.innerHTML = `
      <div class="tp-center">
        ${logoSrc ? `<img class="tp-logo" src="${escapeHtml(logoSrc)}" alt="" />` : ''}
        <div class="tp-title">${escapeHtml(header.title)}</div>
        <div>${escapeHtml(header.addressLine)}</div>
        ${header.phoneLine ? `<div>${escapeHtml(header.phoneLine)}</div>` : ''}
        ${headerBadge}
      </div>

      <div class="tp-divider"></div>

      <div class="tp-meta">
        <div class="tp-row"><span>No Nota</span><span>: ${escapeHtml(invNo)}</span></div>
        <div class="tp-row"><span>Waktu</span><span>: ${escapeHtml(paidAt)}</span></div>
        <div class="tp-row"><span>Customer</span><span>: ${customerLabel}</span></div>
        <div class="tp-row"><span>Kasir</span><span>: ${cashierLabel}</span></div>
      </div>

      <div class="tp-divider"></div>

      ${itemsHtml}

      <div class="tp-divider"></div>

      <div class="tp-row">
        <span>Subtotal (${items.length} Item)</span>
        <span>${formatIDR(invoice.subtotal)}</span>
      </div>
      ${
        invoice.discount_total > 0
          ? `<div class="tp-row"><span>Diskon</span><span>-${formatIDR(invoice.discount_total)}</span></div>`
          : ''
      }
      <div class="tp-row tp-total">
        <span>Total Tagihan</span>
        <span>${formatIDR(invoice.total)}</span>
      </div>

      <div class="tp-divider"></div>

      ${paymentBlockHtml}
      ${notesHtml}

      <div class="tp-divider"></div>

      <div class="tp-footer">
        ${footerStatusHtml}
        <div>dicetak: ${cashierLabel}</div>
      </div>
    `

    void root.offsetHeight
    window.print()
  }

  const printThermal58mm = (invoice: CompletedInvoice, cashierName = 'kasir') => {
    if (isAndroidDevice()) {
      sendToRawBt(invoice, cashierName)
      return
    }
    printBrowser58mm(invoice, cashierName)
  }

  return { printThermal58mm, printBrowser58mm }
}