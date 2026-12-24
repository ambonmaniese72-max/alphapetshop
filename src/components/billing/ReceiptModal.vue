<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue'
import type { CartItem } from '@/types/database'
import { getBranchReceiptHeader } from '@/lib/branchReceipt'
import { isAndroidDevice, buildRawBtIntentUrl } from '@/lib/escposReceipt'
import { sendRawBtUrlViaWs } from '@/lib/rawbtWs'
import { loadBranchLogo } from '@/lib/thermalLogo'
import {
  isNativeApp,
  isNativeBtAvailable,
  listPairedPrinters,
  savePrinterAddress,
  getSavedPrinterAddress,
  printEscPosNative,
  type BtDevice,
} from '@/lib/nativeBtPrint'
import { useReceiptPdf, type ReceiptData } from '@/composables/useReceiptPdf'
import { useReceiptImage } from '@/composables/useReceiptImage'
import { useThermalPrint } from '@/composables/useThermalPrint'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { CheckCircle2, Printer, FileDown, MessageCircle, ImageDown, Share2, Bluetooth } from 'lucide-vue-next'

export interface CompletedInvoice {
  id: string
  branch_id?: string
  customer_name: string
  customer_phone?: string
  items: CartItem[]
  subtotal: number
  discount_total: number
  total: number
  payment_method: string
  received: number
  change: number
  paid_at: string
  payment_mode?: 'full' | 'deposit' | 'settlement'
  paid_before?: number
  payment_amount?: number
  total_paid?: number
  remaining_balance?: number
  cashier_name?: string
  notes?: string
}

const props = defineProps<{
  invoice: CompletedInvoice | null
}>()

const emit = defineEmits<{
  (e: 'close'): void
}>()

const { downloadInvoicePdf, buildWhatsAppUrl } = useReceiptPdf()
const { downloadReceiptImage, shareReceiptImageToWhatsApp } = useReceiptImage()
const { printThermal58mm } = useThermalPrint()
const notice = ref('')
const noticeType = ref<'info' | 'error'>('info')
const logoPreviewUrl = ref('')
const logoFailed = ref(false)
const logoReady = ref(0)
const isPrinting = ref(false)
const showIntentFallback = ref(false)

const showBtPicker = ref(false)
const btDevices = ref<BtDevice[]>([])
const savedBtMac = ref(getSavedPrinterAddress())
const isApk = ref(isNativeApp())
const hasNativeBt = ref(isNativeBtAvailable())

const refreshNativeFlags = () => {
  isApk.value = isNativeApp()
  hasNativeBt.value = isNativeBtAvailable()
}

onMounted(refreshNativeFlags)

const receiptHeader = computed(() => getBranchReceiptHeader(props.invoice?.branch_id))
const isAndroid = computed(() => isAndroidDevice())

watch(
  () => props.invoice?.id,
  () => {
    refreshNativeFlags()
    showIntentFallback.value = false
    showBtPicker.value = false
    notice.value = ''
    savedBtMac.value = getSavedPrinterAddress()
  }
)

watch(
  () => [receiptHeader.value.logoUrl, receiptHeader.value.stripBlackBg] as const,
  async ([url, stripBlackBg]) => {
    logoFailed.value = false
    logoPreviewUrl.value = ''
    if (!url) return
    const asset = await loadBranchLogo(url, { stripBlackBg: Boolean(stripBlackBg) })
    if (receiptHeader.value.logoUrl !== url) return
    if (asset) logoPreviewUrl.value = asset.previewUrl
    logoReady.value++
  },
  { immediate: true }
)

const activeLogoUrl = computed(() => {
  if (logoPreviewUrl.value) return logoPreviewUrl.value
  if (receiptHeader.value.stripBlackBg) return ''
  return receiptHeader.value.logoUrl || ''
})

const rawBtIntentUrl = computed(() => {
  void logoReady.value
  if (!props.invoice || (!isAndroid.value && !hasNativeBt.value)) return ''
  try {
    return buildRawBtIntentUrl(props.invoice, props.invoice.cashier_name || 'kasir')
  } catch {
    return ''
  }
})

const extractBase64FromRawBtUrl = (url: string): string => {
  const match = url.match(/base64,([^#;]+)/i)
  if (!match || !match[1]) {
    throw new Error('Data ESC/POS tidak valid untuk print Bluetooth.')
  }
  return match[1].trim()
}

const showNotice = (msg: string, type: 'info' | 'error' = 'info', duration = 3000) => {
  notice.value = msg
  noticeType.value = type
  setTimeout(() => {
    if (notice.value === msg) notice.value = ''
  }, duration)
}

const formatIDR = (val: number) =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(val || 0)

const isDeposit = computed(() => {
  if (!props.invoice) return false
  return props.invoice.payment_mode === 'deposit' || (props.invoice.remaining_balance ?? 0) > 0
})

const isSettlement = computed(() => {
  if (!props.invoice || isDeposit.value) return false
  return props.invoice.payment_mode === 'settlement'
})

const paidBefore = computed(() => Math.max(0, Number(props.invoice?.paid_before ?? 0)))
const payAmount = computed(() => {
  if (!props.invoice) return 0
  if (typeof props.invoice.payment_amount === 'number') return props.invoice.payment_amount
  if (isDeposit.value) return Math.min(props.invoice.total, props.invoice.received)
  return props.invoice.total
})
const remainingBalance = computed(() => Math.max(0, Number(props.invoice?.remaining_balance ?? 0)))

const normalizeWaPhone = (phone?: string) => {
  const digits = (phone || '').replace(/\D/g, '')
  if (!digits) return ''
  if (digits.startsWith('0')) return `62${digits.slice(1)}`
  if (digits.startsWith('8')) return `62${digits}`
  return digits
}

const toReceiptData = (inv: CompletedInvoice): ReceiptData => ({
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

const buildDpWhatsAppUrl = (inv: CompletedInvoice) => {
  const header = getBranchReceiptHeader(inv.branch_id)
  const invNo = `INV-${inv.id.slice(0, 8).toUpperCase()}`
  const dateStr = new Date(inv.paid_at).toLocaleString('id-ID')
  const title = isDeposit.value ? 'STRUK DP / DEPOSIT' : 'STRUK PELUNASAN'
  const lines = [
    `*${header.title}*`,
    header.addressLine,
    `--------------------------------`,
    `*${title}*`,
    `No. Nota: ${invNo}`,
    `Tanggal: ${dateStr}`,
    `Pelanggan: ${inv.customer_name}`,
    `--------------------------------`,
    ...inv.items.map((it) => `- ${it.description} (${it.qty} ${it.unit}) - ${formatIDR(it.subtotal)}`),
    `--------------------------------`,
    ...(inv.discount_total > 0
      ? [`Subtotal: ${formatIDR(inv.subtotal)}`, `Diskon: -${formatIDR(inv.discount_total)}`]
      : []),
    `*Total Tagihan: ${formatIDR(inv.total)}*`,
    ...(paidBefore.value > 0 ? [`DP Sebelumnya: ${formatIDR(paidBefore.value)}`] : []),
    `${isDeposit.value ? 'DP Dibayar' : 'Pelunasan'} (${inv.payment_method.toUpperCase()}): ${formatIDR(payAmount.value)}`,
    ...(inv.payment_method === 'cash' && inv.change > 0
      ? [`Diterima: ${formatIDR(inv.received)}`, `Kembalian: ${formatIDR(inv.change)}`]
      : []),
    isDeposit.value ? `*SISA TAGIHAN: ${formatIDR(remainingBalance.value)}*` : `*STATUS: LUNAS*`,
    ...(inv.notes ? [`Catatan: ${inv.notes}`] : []),
    `--------------------------------`,
    isDeposit.value
      ? `Simpan pesan ini sebagai bukti DP untuk pelunasan.`
      : `Terima kasih telah berkunjung ke ${header.name}.`,
  ]
  const waPhone = normalizeWaPhone(inv.customer_phone)
  const text = encodeURIComponent(lines.join('\n'))
  return waPhone ? `https://wa.me/${waPhone}?text=${text}` : `https://wa.me/?text=${text}`
}

const handleDownloadPdf = async () => {
  if (!props.invoice) return
  try {
    const mode = await downloadInvoicePdf(toReceiptData(props.invoice))
    showNotice(
      mode === 'native' ? 'PDF tersimpan di folder Download.' : 'PDF berhasil diunduh.',
      'info',
      3500
    )
  } catch (err: any) {
    showNotice(err?.message || 'Gagal menyimpan PDF.', 'error', 4500)
  }
}

const handleDownloadImage = async () => {
  if (!props.invoice) return
  try {
    const mode = await downloadReceiptImage(props.invoice)
    showNotice(
      mode === 'native'
        ? 'Gambar struk tersimpan di Galeri (Pictures/AlphaPetshop).'
        : 'Gambar struk berhasil diunduh.',
      'info',
      3500
    )
  } catch (err: any) {
    showNotice(err?.message || 'Gagal mengunduh gambar struk.', 'error', 4000)
  }
}

const handleShareImageWa = async () => {
  if (!props.invoice) return
  try {
    const result = await shareReceiptImageToWhatsApp(props.invoice)
    if (result === 'copied') {
      showNotice('Gambar tersalin! Tinggal Ctrl + V di chat WhatsApp.', 'info', 4000)
    }
  } catch (err: any) {
    showNotice(err?.message || 'Gagal membagikan gambar ke WhatsApp.', 'error', 4000)
  }
}

const handleSendWhatsApp = () => {
  if (!props.invoice) return
  const url =
    isDeposit.value || isSettlement.value
      ? buildDpWhatsAppUrl(props.invoice)
      : buildWhatsAppUrl(toReceiptData(props.invoice))
  window.open(url, '_blank', 'noopener,noreferrer')
}

const printReceipt = () => {
  if (!props.invoice) return
  try {
    printThermal58mm(props.invoice, props.invoice.cashier_name || 'kasir')
  } catch (err: any) {
    showNotice(err?.message || 'Gagal membuka print.', 'error', 4500)
  }
}

const openBtPicker = async () => {
  refreshNativeFlags()
  try {
    btDevices.value = await listPairedPrinters()
    showBtPicker.value = true
    if (!btDevices.value.length) {
      showNotice('Belum ada perangkat Bluetooth yang di-pair di HP.', 'error', 4000)
    }
  } catch (err: any) {
    showNotice(err?.message || 'Gagal membaca daftar Bluetooth.', 'error', 4500)
  }
}

const selectBtDevice = (device: BtDevice) => {
  const mac = device.address || device.id || ''
  if (!mac) return
  savePrinterAddress(mac)
  savedBtMac.value = mac
  showBtPicker.value = false
  showNotice(`Printer dipilih: ${device.name || mac}`, 'info', 3000)
}

const handlePrintClick = async () => {
  if (!props.invoice) return
  refreshNativeFlags()

  // 1. Jalur Native APK Android (cek langsung saat diklik)
  if (isNativeBtAvailable()) {
    if (!rawBtIntentUrl.value) {
      showNotice('Gagal menyiapkan data Print. Cek detail invoice.', 'error', 4500)
      return
    }
    if (isPrinting.value) return
    isPrinting.value = true
    try {
      const base64 = extractBase64FromRawBtUrl(rawBtIntentUrl.value)
      await printEscPosNative(base64)
      savedBtMac.value = getSavedPrinterAddress()
      showNotice('Struk terkirim ke printer Bluetooth.', 'info', 2500)
    } catch (err: any) {
      showNotice(err?.message || 'Gagal print via Bluetooth.', 'error', 6000)
    } finally {
      isPrinting.value = false
    }
    return
  }

  // Jangan jatuh ke RawBT WS kalau memang berjalan di dalam APK lama
  if (isNativeApp()) {
    showNotice('Plugin Bluetooth APK belum aktif. Install ulang APK versi terbaru.', 'error', 6000)
    return
  }

  // 2. Jalur Desktop / Non-Android Browser
  if (!isAndroid.value) {
    printReceipt()
    return
  }

  // 3. Jalur Android Browser (RawBT WS + fallback dialog)
  if (!rawBtIntentUrl.value) {
    showNotice('Gagal menyiapkan data Print. Cek detail invoice.', 'error', 4500)
    return
  }
  if (isPrinting.value) return
  isPrinting.value = true
  showIntentFallback.value = false
  try {
    await sendRawBtUrlViaWs(rawBtIntentUrl.value)
    showNotice('Struk terkirim ke printer.', 'info', 2500)
  } catch (err: any) {
    showIntentFallback.value = true
    showNotice(err?.message || 'Gagal konek ke server RawBT.', 'error', 7000)
  } finally {
    isPrinting.value = false
  }
}

const handleRawBtLinkClick = (url: string, e: MouseEvent) => {
  if (!url) {
    e.preventDefault()
    showNotice('Gagal menyiapkan data Print. Cek detail invoice.', 'error', 4500)
    return
  }
  showNotice('Mengirim struk ke printer...', 'info', 3000)
}
</script>

<template>
  <div v-if="invoice" class="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 print:static print:bg-white print:p-0">
    <Card class="w-full max-w-sm bg-background border-border max-h-[92vh] overflow-y-auto print:border-0 print:shadow-none print:max-w-full">
      <CardHeader class="text-center pb-2 border-b border-dashed border-border space-y-1">
        <div class="flex justify-center mb-1">
          <img
            v-if="activeLogoUrl && !logoFailed"
            :src="activeLogoUrl"
            :alt="receiptHeader.name"
            class="h-14 w-14 object-contain"
            @error="logoFailed = true"
          />
          <CheckCircle2 v-else class="h-8 w-8 print:hidden" :class="isDeposit ? 'text-amber-500' : 'text-primary'" />
        </div>
        <CardTitle class="text-base font-bold">{{ receiptHeader.title }}</CardTitle>
        <p class="text-xs text-muted-foreground">{{ receiptHeader.addressLine }}</p>
        <div class="flex items-center justify-center gap-2 pt-0.5">
          <p class="text-[11px] text-muted-foreground font-mono">INV-{{ invoice.id.slice(0, 8).toUpperCase() }}</p>
          <Badge
            v-if="isDeposit"
            variant="outline"
            class="text-[10px] px-1.5 py-0 border-amber-500/50 bg-amber-500/10 text-amber-600 dark:text-amber-400"
          >
            DP / BELUM LUNAS
          </Badge>
          <Badge
            v-else-if="isSettlement"
            variant="outline"
            class="text-[10px] px-1.5 py-0 border-emerald-500/50 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
          >
            PELUNASAN (LUNAS)
          </Badge>
        </div>
      </CardHeader>
      <CardContent class="p-4 space-y-3 text-xs">
        <div class="flex justify-between">
          <span class="text-muted-foreground">Customer</span>
          <span class="font-medium">{{ invoice.customer_name }}</span>
        </div>
        <div class="flex justify-between">
          <span class="text-muted-foreground">Date</span>
          <span>{{ new Date(invoice.paid_at).toLocaleString('id-ID') }}</span>
        </div>

        <div class="border-t border-b border-dashed border-border py-2 space-y-1.5">
          <div v-for="(item, i) in invoice.items" :key="i" class="flex justify-between gap-2">
            <span>{{ item.description }} ({{ item.qty }} {{ item.unit }})</span>
            <span class="font-mono whitespace-nowrap">{{ formatIDR(item.subtotal) }}</span>
          </div>
        </div>

        <div class="space-y-1 font-medium">
          <div v-if="invoice.discount_total > 0" class="flex justify-between text-muted-foreground">
            <span>Subtotal</span>
            <span>{{ formatIDR(invoice.subtotal) }}</span>
          </div>
          <div v-if="invoice.discount_total > 0" class="flex justify-between text-muted-foreground">
            <span>Discount</span>
            <span>-{{ formatIDR(invoice.discount_total) }}</span>
          </div>
          <div class="flex justify-between text-sm font-bold pt-1">
            <span>{{ isDeposit || isSettlement ? 'TOTAL TAGIHAN' : 'TOTAL' }}</span>
            <span>{{ formatIDR(invoice.total) }}</span>
          </div>

          <template v-if="isDeposit">
            <div v-if="paidBefore > 0" class="flex justify-between text-muted-foreground">
              <span>DP Sebelumnya</span>
              <span>{{ formatIDR(paidBefore) }}</span>
            </div>
            <div class="flex justify-between uppercase">
              <span class="text-muted-foreground">DP Dibayar ({{ invoice.payment_method }})</span>
              <span>{{ formatIDR(payAmount) }}</span>
            </div>
            <div v-if="invoice.payment_method === 'cash'" class="flex justify-between text-muted-foreground">
              <span>Uang Diterima</span>
              <span>{{ formatIDR(invoice.received) }}</span>
            </div>
            <div v-if="invoice.payment_method === 'cash'" class="flex justify-between text-muted-foreground">
              <span>Kembalian</span>
              <span>{{ formatIDR(invoice.change) }}</span>
            </div>
            <div class="flex justify-between text-sm font-bold pt-1.5 mt-1 border-t border-dashed border-border text-amber-600 dark:text-amber-400">
              <span>SISA TAGIHAN</span>
              <span>{{ formatIDR(remainingBalance) }}</span>
            </div>
          </template>

          <template v-else-if="isSettlement">
            <div class="flex justify-between text-muted-foreground">
              <span>DP Sebelumnya</span>
              <span>{{ formatIDR(paidBefore) }}</span>
            </div>
            <div class="flex justify-between uppercase">
              <span class="text-muted-foreground">Pelunasan ({{ invoice.payment_method }})</span>
              <span>{{ formatIDR(payAmount) }}</span>
            </div>
            <div v-if="invoice.payment_method === 'cash'" class="flex justify-between text-muted-foreground">
              <span>Uang Diterima</span>
              <span>{{ formatIDR(invoice.received) }}</span>
            </div>
            <div v-if="invoice.payment_method === 'cash'" class="flex justify-between text-muted-foreground">
              <span>Kembalian</span>
              <span>{{ formatIDR(invoice.change) }}</span>
            </div>
          </template>

          <template v-else>
            <div class="flex justify-between uppercase">
              <span class="text-muted-foreground">Paid ({{ invoice.payment_method }})</span>
              <span>{{ formatIDR(invoice.received) }}</span>
            </div>
            <div v-if="invoice.payment_method === 'cash'" class="flex justify-between">
              <span class="text-muted-foreground">Change</span>
              <span>{{ formatIDR(invoice.change) }}</span>
            </div>
          </template>
        </div>

        <p v-if="invoice.notes" class="rounded bg-muted/60 px-2.5 py-1.5 text-[11px] text-muted-foreground">
          Catatan: {{ invoice.notes }}
        </p>

        <p class="text-center text-[11px] text-muted-foreground pt-1">
          {{ isDeposit ? 'Simpan struk ini sebagai bukti DP untuk pelunasan.' : `Thank you for visiting ${receiptHeader.name}.` }}
        </p>

        <p
          v-if="isDeposit || isSettlement"
          class="text-center text-[10px] text-amber-600 dark:text-amber-400 print:hidden"
        >
          Untuk rincian DP & sisa tagihan lengkap, gunakan <strong>Print</strong> atau <strong>WA Teks</strong>.
        </p>

        <p
          v-if="notice"
          :class="[
            'text-center text-[11px] font-medium rounded-md py-1.5 px-2 print:hidden',
            noticeType === 'error'
              ? 'text-destructive bg-destructive/10 border border-destructive/20'
              : 'text-primary bg-secondary',
          ]"
        >
          {{ notice }}
        </p>

        <div v-if="hasNativeBt" class="space-y-1.5 print:hidden">
          <button
            type="button"
            class="flex w-full items-center justify-center gap-1 text-[11px] font-medium text-primary hover:underline"
            @click="openBtPicker"
          >
            <Bluetooth class="h-3 w-3" />
            <span>{{ savedBtMac ? `Printer BT: ${savedBtMac} (Ganti)` : 'Pilih Printer Bluetooth' }}</span>
          </button>
          <div v-if="showBtPicker && btDevices.length" class="rounded-md border border-border bg-muted/40 p-1.5 space-y-1">
            <button
              v-for="dev in btDevices"
              :key="dev.address || dev.id"
              type="button"
              class="w-full rounded px-2 py-1.5 text-left text-[11px] hover:bg-background flex justify-between items-center"
              @click="selectBtDevice(dev)"
            >
              <span class="font-medium truncate">{{ dev.name || 'Printer BT' }}</span>
              <span class="font-mono text-[10px] text-muted-foreground">{{ dev.address || dev.id }}</span>
            </button>
          </div>
        </div>

        <a
          v-if="!isApk && !hasNativeBt && isAndroid && showIntentFallback && rawBtIntentUrl"
          :href="rawBtIntentUrl"
          class="block text-center text-[11px] font-medium text-primary underline underline-offset-2 print:hidden"
          @click="handleRawBtLinkClick(rawBtIntentUrl, $event)"
        >
          Kirim lewat dialog RawBT (cadangan)
        </a>

        <div class="grid grid-cols-2 gap-2 pt-2 print:hidden">
          <Button variant="outline" size="sm" class="gap-1.5" @click="handleDownloadPdf">
            <FileDown class="h-3.5 w-3.5" />
            <span>PDF</span>
          </Button>
          <Button variant="outline" size="sm" class="gap-1.5" @click="handleDownloadImage">
            <ImageDown class="h-3.5 w-3.5" />
            <span>Gambar (PNG)</span>
          </Button>
          <Button variant="outline" size="sm" class="gap-1.5" @click="handleShareImageWa">
            <Share2 class="h-3.5 w-3.5" />
            <span>WA Gambar</span>
          </Button>
          <Button variant="outline" size="sm" class="gap-1.5" @click="handleSendWhatsApp">
            <MessageCircle class="h-3.5 w-3.5" />
            <span>WA Teks</span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            class="gap-1.5"
            :disabled="isPrinting"
            @click="handlePrintClick"
          >
            <Printer class="h-3.5 w-3.5" />
            <span>{{ isPrinting ? 'Mencetak...' : 'Print' }}</span>
          </Button>
          <Button size="sm" @click="emit('close')">Done</Button>
        </div>
      </CardContent>
    </Card>
  </div>
</template>