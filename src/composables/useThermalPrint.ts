import type { CompletedInvoice } from '@/components/billing/ReceiptModal.vue'

const formatIDR = (val: number) =>
  new Intl.NumberFormat('id-ID', {
    maximumFractionDigits: 0,
  }).format(val || 0)

export function useThermalPrint() {
  const printThermal58mm = (invoice: CompletedInvoice, cashierName = 'kasir') => {
    const invNo = `INV-${invoice.id.slice(0, 8).toUpperCase()}`
    const paidAt = new Date(invoice.paid_at).toLocaleString('id-ID', {
      day: '2-digit',
      month: '2-digit',
      year: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })

    const itemsHtml = invoice.items
      .map(
        (item) => `
        <div class="item">
          <div class="item-name">${item.description}</div>
          <div class="row">
            <span>${item.qty}x @${formatIDR(item.unit_price)}</span>
            <span>${formatIDR(item.subtotal)}</span>
          </div>
        </div>`
      )
      .join('')

    const paymentLabel = (invoice.payment_method || '-').toUpperCase()

    const html = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${invNo}</title>
  <style>
    @page {
      size: 58mm auto;
      margin: 0;
    }
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }
    body {
      width: 58mm;
      padding: 3mm 3mm 8mm;
      font-family: 'Courier New', Courier, monospace;
      font-size: 11px;
      line-height: 1.35;
      color: #000;
      background: #fff;
    }
    .center { text-align: center; }
    .bold { font-weight: bold; }
    .title { font-size: 14px; font-weight: bold; margin-bottom: 2px; }
    .divider {
      border-top: 1px dashed #000;
      margin: 5px 0;
    }
    .row {
      display: flex;
      justify-content: space-between;
      gap: 6px;
    }
    .meta .row span:first-child { width: 58px; flex-shrink: 0; }
    .meta .row span:last-child { text-align: left; flex: 1; }
    .item { margin-bottom: 4px; }
    .item-name { font-weight: bold; word-break: break-word; }
    .total { font-size: 12px; font-weight: bold; }
    .footer { margin-top: 8px; font-size: 10px; text-align: center; }
  </style>
</head>
<body>
  <div class="center">
    <div class="title">ALPHA PETSHOP</div>
    <div>Jl. Raya Dukuh Kupang Barat 21</div>
    <div>WA 0851-7231-5621</div>
  </div>

  <div class="divider"></div>

  <div class="meta">
    <div class="row"><span>No Nota</span><span>: ${invNo}</span></div>
    <div class="row"><span>Waktu</span><span>: ${paidAt}</span></div>
    <div class="row"><span>Customer</span><span>: ${invoice.customer_name || 'Walk-in'}</span></div>
    <div class="row"><span>Kasir</span><span>: ${cashierName}</span></div>
  </div>

  <div class="divider"></div>

  ${itemsHtml}

  <div class="divider"></div>

  <div class="row">
    <span>Subtotal (${invoice.items.length} Item)</span>
    <span>${formatIDR(invoice.subtotal)}</span>
  </div>
  ${
    invoice.discount_total > 0
      ? `<div class="row"><span>Diskon</span><span>-${formatIDR(invoice.discount_total)}</span></div>`
      : ''
  }
  <div class="row total">
    <span>Total</span>
    <span>${formatIDR(invoice.total)}</span>
  </div>

  <div class="divider"></div>

  <div class="row">
    <span>${paymentLabel}</span>
    <span>${formatIDR(invoice.payment_method === 'cash' ? invoice.received : invoice.total)}</span>
  </div>
  ${
    invoice.payment_method === 'cash'
      ? `<div class="row"><span>Kembalian</span><span>${formatIDR(invoice.change)}</span></div>`
      : ''
  }

  <div class="divider"></div>

  <div class="footer">
    <div>Barang yang sudah dibeli tidak</div>
    <div>dapat dikembalikan</div>
    <div style="margin-top:4px;">Terbayar ${paidAt}</div>
    <div>dicetak: ${cashierName}</div>
  </div>

  <script>
    window.onload = function () {
      window.focus();
      window.print();
      setTimeout(function () { window.close(); }, 300);
    };
  </script>
</body>
</html>`

    const win = window.open('', '_blank', 'width=320,height=600')
    if (!win) {
      throw new Error('Popup cetak diblokir browser. Izinkan popup untuk situs ini.')
    }
    win.document.open()
    win.document.write(html)
    win.document.close()
  }

  return { printThermal58mm }
}
