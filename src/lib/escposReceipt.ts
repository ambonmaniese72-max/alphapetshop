import type { CompletedInvoice } from '@/components/billing/ReceiptModal.vue'
import { getBranchReceiptHeader } from '@/lib/branchReceipt'
import { getCachedLogoEscPos } from '@/lib/thermalLogo'

const LINE_WIDTH = 32
const RAWBT_PACKAGE = 'ru.a402d.rawbtprinter'

const CMD_INIT = [0x1b, 0x40]
const CMD_ALIGN_LEFT = [0x1b, 0x61, 0x00]
const CMD_ALIGN_CENTER = [0x1b, 0x61, 0x01]
const CMD_BOLD_ON = [0x1b, 0x45, 0x01]
const CMD_BOLD_OFF = [0x1b, 0x45, 0x00]
const CMD_SIZE_NORMAL = [0x1d, 0x21, 0x00]
const CMD_SIZE_TALL = [0x1d, 0x21, 0x01]

const formatIDR = (val: number) =>
  new Intl.NumberFormat('id-ID', {
    maximumFractionDigits: 0,
  }).format(val || 0)

const toAscii = (value: unknown): string =>
  String(value ?? '')
    .replace(/[\u2022\u00b7]/g, '-')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\r?\n/g, ' ')
    .replace(/[^\x20-\x7e]/g, '')
    .replace(/\s+/g, ' ')
    .trim()

const wrapText = (value: unknown, width = LINE_WIDTH): string[] => {
  const clean = toAscii(value)
  if (!clean) return []
  const words = clean.split(' ')
  const lines: string[] = []
  let current = ''

  for (const word of words) {
    if (word.length > width) {
      if (current) {
        lines.push(current)
        current = ''
      }
      for (let i = 0; i < word.length; i += width) {
        lines.push(word.slice(i, i + width))
      }
      continue
    }
    if (!current) {
      current = word
    } else if (current.length + 1 + word.length <= width) {
      current += ` ${word}`
    } else {
      lines.push(current)
      current = word
    }
  }
  if (current) lines.push(current)
  return lines
}

class EscPosBuilder {
  private bytes: number[] = []

  cmd(seq: number[]): this {
    for (let i = 0; i < seq.length; i++) this.bytes.push(seq[i] ?? 0)
    return this
  }

  rawLine(text = ''): this {
    const clean = toAscii(text)
    for (let i = 0; i < clean.length; i++) {
      this.bytes.push(clean.charCodeAt(i))
    }
    this.bytes.push(0x0a)
    return this
  }

  wrappedLines(text: unknown, width = LINE_WIDTH): this {
    for (const line of wrapText(text, width)) {
      this.rawLine(line)
    }
    return this
  }

  divider(): this {
    return this.rawLine('-'.repeat(LINE_WIDTH))
  }

  meta(label: string, value: string): this {
    const prefix = `${toAscii(label).padEnd(8, ' ')}: `
    const maxVal = LINE_WIDTH - prefix.length
    const lines = wrapText(value, maxVal)
    if (!lines.length) return this.rawLine(`${prefix}-`)
    this.rawLine(`${prefix}${lines[0]}`)
    const indent = ' '.repeat(prefix.length)
    for (let i = 1; i < lines.length; i++) {
      this.rawLine(`${indent}${lines[i]}`)
    }
    return this
  }

  row(left: string, right: string): this {
    const r = toAscii(right)
    const l = toAscii(left)
    const space = LINE_WIDTH - l.length - r.length
    if (space >= 1) {
      return this.rawLine(`${l}${' '.repeat(space)}${r}`)
    }
    const maxLeft = Math.max(1, LINE_WIDTH - r.length - 1)
    const wrapped = wrapText(l, LINE_WIDTH)
    for (let i = 0; i < wrapped.length - 1; i++) {
      this.rawLine(wrapped[i] ?? '')
    }
    const last = wrapped[wrapped.length - 1] ?? ''
    if (last.length <= maxLeft) {
      return this.rawLine(`${last}${' '.repeat(LINE_WIDTH - last.length - r.length)}${r}`)
    }
    this.rawLine(last)
    return this.rawLine(r.padStart(LINE_WIDTH, ' '))
  }

  feed(count = 1): this {
    for (let i = 0; i < count; i++) this.bytes.push(0x0a)
    return this
  }

  toBase64(): string {
    let binary = ''
    for (let i = 0; i < this.bytes.length; i++) {
      binary += String.fromCharCode(this.bytes[i] ?? 0)
    }
    return btoa(binary)
  }
}

export const isAndroidDevice = (): boolean =>
  typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent || '')

export function buildEscPosReceiptBase64(
  invoice: CompletedInvoice,
  cashierName = 'kasir'
): string {
  const header = getBranchReceiptHeader(invoice.branch_id)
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

  const paymentLabel = (invoice.payment_method || '-').toUpperCase()
  const customerLabel = invoice.customer_name || 'Walk-in'
  const cashierLabel = cashierName || invoice.cashier_name || 'kasir'
  const items = invoice.items || []

  const b = new EscPosBuilder()
  const logoCmd = getCachedLogoEscPos(header.logoUrl)
  b.cmd(CMD_INIT).cmd(CMD_ALIGN_CENTER)
  if (logoCmd) b.cmd(logoCmd).feed(1)
  b.cmd(CMD_BOLD_ON).cmd(CMD_SIZE_TALL)
  b.wrappedLines(header.title)
  b.cmd(CMD_SIZE_NORMAL).cmd(CMD_BOLD_OFF)
  b.wrappedLines(header.addressLine)
  if (header.phoneLine) b.wrappedLines(header.phoneLine)
  if (isDeposit) {
    b.cmd(CMD_BOLD_ON).rawLine('** STRUK DP / DEPOSIT **').cmd(CMD_BOLD_OFF)
  } else if (isSettlement) {
    b.cmd(CMD_BOLD_ON).rawLine('** STRUK PELUNASAN **').cmd(CMD_BOLD_OFF)
  }

  b.cmd(CMD_ALIGN_LEFT).divider()
  b.meta('No Nota', invNo)
  b.meta('Waktu', paidAt)
  b.meta('Customer', customerLabel)
  b.meta('Kasir', cashierLabel)
  b.divider()

  for (const item of items) {
    b.cmd(CMD_BOLD_ON).wrappedLines(item.description).cmd(CMD_BOLD_OFF)
    b.row(`${item.qty}x @${formatIDR(item.unit_price)}`, formatIDR(item.subtotal))
  }

  b.divider()
  b.row(`Subtotal (${items.length} Item)`, formatIDR(invoice.subtotal))
  if (invoice.discount_total > 0) {
    b.row('Diskon', `-${formatIDR(invoice.discount_total)}`)
  }
  b.cmd(CMD_BOLD_ON).row('Total Tagihan', formatIDR(invoice.total)).cmd(CMD_BOLD_OFF)
  b.divider()

  if (isDeposit) {
    if (paidBefore > 0) b.row('DP Sebelumnya', formatIDR(paidBefore))
    b.row(`DP (${paymentLabel})`, formatIDR(payAmount))
    if (invoice.payment_method === 'cash') {
      b.row('Diterima', formatIDR(invoice.received))
      b.row('Kembalian', formatIDR(invoice.change))
    }
    b.divider()
    b.cmd(CMD_BOLD_ON).row('SISA TAGIHAN', formatIDR(remaining)).cmd(CMD_BOLD_OFF)
  } else if (isSettlement) {
    b.row('DP Sebelumnya', formatIDR(paidBefore))
    b.row(`Lunas (${paymentLabel})`, formatIDR(payAmount))
    if (invoice.payment_method === 'cash') {
      b.row('Diterima', formatIDR(invoice.received))
      b.row('Kembalian', formatIDR(invoice.change))
    }
  } else {
    b.row(paymentLabel, formatIDR(invoice.payment_method === 'cash' ? invoice.received : invoice.total))
    if (invoice.payment_method === 'cash') {
      b.row('Kembalian', formatIDR(invoice.change))
    }
  }

  if (invoice.notes) {
    b.divider()
    b.wrappedLines(`Catatan: ${invoice.notes}`)
  }

  b.divider().cmd(CMD_ALIGN_CENTER)
  if (isDeposit) {
    b.rawLine('Simpan struk ini untuk')
    b.rawLine('pelunasan tagihan')
    b.feed(1)
    b.rawLine(`DP ${paidAt}`)
  } else {
    b.rawLine('Barang yang sudah dibeli tidak')
    b.rawLine('dapat dikembalikan')
    b.feed(1)
    b.rawLine(`LUNAS ${paidAt}`)
  }
  b.rawLine(`dicetak: ${toAscii(cashierLabel)}`)
  b.feed(4)

  return b.toBase64()
}

export function buildRawBtIntentUrl(
  invoice: CompletedInvoice,
  cashierName = 'kasir'
): string {
  const b64 = buildEscPosReceiptBase64(invoice, cashierName)
  return `intent:base64,${b64}#Intent;scheme=rawbt;package=${RAWBT_PACKAGE};end;`
}

export function buildRawBtSchemeUrl(
  invoice: CompletedInvoice,
  cashierName = 'kasir'
): string {
  const b64 = buildEscPosReceiptBase64(invoice, cashierName)
  return `rawbt:base64,${b64}`
}

export function sendToRawBt(
  invoice: CompletedInvoice,
  cashierName = 'kasir',
  mode: 'intent' | 'scheme' = 'intent'
): void {
  const url =
    mode === 'scheme'
      ? buildRawBtSchemeUrl(invoice, cashierName)
      : buildRawBtIntentUrl(invoice, cashierName)
  const link = document.createElement('a')
  link.href = url
  link.rel = 'noopener'
  document.body.appendChild(link)
  link.click()
  window.setTimeout(() => link.remove(), 1500)
}