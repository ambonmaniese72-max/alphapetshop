<script setup lang="ts">
import { ref } from 'vue'
import type { CartItem } from '@/types/database'
import { useReceiptPdf, type ReceiptData } from '@/composables/useReceiptPdf'
import { useReceiptImage } from '@/composables/useReceiptImage'
import { useThermalPrint } from '@/composables/useThermalPrint'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { CheckCircle2, Printer, FileDown, MessageCircle, ImageDown, Share2 } from 'lucide-vue-next'

export interface CompletedInvoice {
  id: string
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

const showNotice = (msg: string, type: 'info' | 'error' = 'info', duration = 3000) => {
  notice.value = msg
  noticeType.value = type
  setTimeout(() => {
    if (notice.value === msg) notice.value = ''
  }, duration)
}

const formatIDR = (val: number) =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(val)

const toReceiptData = (inv: CompletedInvoice): ReceiptData => ({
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
  amountPaid: inv.received,
  change: inv.change,
})

const handleDownloadPdf = () => {
  if (!props.invoice) return
  downloadInvoicePdf(toReceiptData(props.invoice))
}

const handleDownloadImage = async () => {
  if (!props.invoice) return
  try {
    await downloadReceiptImage(props.invoice)
    showNotice('Gambar struk berhasil diunduh.', 'info', 2500)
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
  const url = buildWhatsAppUrl(toReceiptData(props.invoice))
  window.open(url, '_blank', 'noopener,noreferrer')
}

const printReceipt = () => {
  if (!props.invoice) return
  try {
    printThermal58mm(props.invoice)
  } catch (err: any) {
    showNotice(err?.message || 'Gagal membuka print thermal 58mm.', 'error', 4500)
  }
}
</script>

<template>
  <div v-if="invoice" class="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 print:static print:bg-white print:p-0">
    <Card class="w-full max-w-sm bg-background border-border print:border-0 print:shadow-none print:max-w-full">
      <CardHeader class="text-center pb-2 border-b border-dashed border-border">
        <div class="flex justify-center mb-2 print:hidden">
          <CheckCircle2 class="h-8 w-8 text-primary" />
        </div>
        <CardTitle class="text-base font-bold">ALPHA PET SHOP</CardTitle>
        <p class="text-xs text-muted-foreground">Jl. Raya Dukuh Kupang Barat 21, Surabaya</p>
        <p class="text-[11px] text-muted-foreground font-mono">INV-{{ invoice.id.slice(0, 8).toUpperCase() }}</p>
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
            <span>TOTAL</span>
            <span>{{ formatIDR(invoice.total) }}</span>
          </div>
          <div class="flex justify-between uppercase">
            <span class="text-muted-foreground">Paid ({{ invoice.payment_method }})</span>
            <span>{{ formatIDR(invoice.received) }}</span>
          </div>
          <div v-if="invoice.payment_method === 'cash'" class="flex justify-between">
            <span class="text-muted-foreground">Change</span>
            <span>{{ formatIDR(invoice.change) }}</span>
          </div>
        </div>

        <p class="text-center text-[11px] text-muted-foreground pt-2">Thank you for visiting Alpha Pet Shop.</p>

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
          <Button variant="outline" size="sm" class="gap-1.5" @click="printReceipt">
            <Printer class="h-3.5 w-3.5" />
            <span>Print 58mm</span>
          </Button>
          <Button size="sm" @click="emit('close')">Done</Button>
        </div>
      </CardContent>
    </Card>
  </div>
</template>
