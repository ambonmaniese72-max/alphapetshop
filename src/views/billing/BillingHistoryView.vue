<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { supabase } from '@/lib/supabase'
import { useI18n } from '@/composables/useI18n'
import ReceiptModal, { type CompletedInvoice } from '@/components/billing/ReceiptModal.vue'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { RefreshCw, Search, Printer, Ban } from 'lucide-vue-next'

interface InvoiceRow {
  id: string
  customer_name: string | null
  payment_method: string | null
  status: string
  total_amount: number
  paid_at: string | null
  created_at: string
}

const { locale } = useI18n()

const loading = ref(false)
const voidingId = ref<string | null>(null)
const statusFilter = ref<'paid' | 'void'>('paid')
const search = ref('')
const invoices = ref<InvoiceRow[]>([])
const errorMsg = ref('')
const successMsg = ref('')
const selectedInvoice = ref<CompletedInvoice | null>(null)

const text = computed(() =>
  locale.value === 'en'
    ? {
        title: 'Transaction History',
        subtitle: 'Completed & voided invoices, reprint PDF / PNG & WhatsApp receipts.',
        searchPlaceholder: 'Search invoice ID or customer...',
        refresh: 'Refresh',
        tabPaid: 'Paid',
        tabVoid: 'Voided',
        empty: 'No transactions found.',
        colNo: 'Invoice ID',
        colCustomer: 'Customer',
        colMethod: 'Payment',
        colStatus: 'Status',
        colTotal: 'Total',
        colDate: 'Date',
        colAction: 'Actions',
        reprint: 'Receipt',
        voidBtn: 'Void',
        walkIn: 'Walk-in Customer',
        voidPrompt: 'Enter reason for voiding this invoice (stock will be returned automatically):',
        voidDefaultReason: 'Cashier input error',
        voidSuccess: 'Invoice voided and stock returned.',
      }
    : {
        title: 'Riwayat Transaksi',
        subtitle: 'Daftar invoice lunas & batal, cetak ulang PDF / PNG, dan kirim WhatsApp.',
        searchPlaceholder: 'Cari ID invoice atau nama pelanggan...',
        refresh: 'Muat Ulang',
        tabPaid: 'Lunas',
        tabVoid: 'Dibatalkan (Void)',
        empty: 'Belum ada transaksi.',
        colNo: 'ID Invoice',
        colCustomer: 'Pelanggan',
        colMethod: 'Pembayaran',
        colStatus: 'Status',
        colTotal: 'Total',
        colDate: 'Tanggal',
        colAction: 'Aksi',
        reprint: 'Struk',
        voidBtn: 'Void',
        walkIn: 'Pelanggan Umum',
        voidPrompt: 'Masukkan alasan pembatalan nota (stok akan otomatis dikembalikan):',
        voidDefaultReason: 'Salah input kasir',
        voidSuccess: 'Invoice dibatalkan dan stok berhasil dikembalikan.',
      }
)

const shortInv = (id: string) => `INV-${id.slice(0, 8).toUpperCase()}`

const filteredInvoices = computed(() => {
  const q = search.value.trim().toLowerCase()
  return invoices.value.filter((inv) => {
    const matchStatus = inv.status === statusFilter.value
    const matchQuery =
      !q ||
      shortInv(inv.id).toLowerCase().includes(q) ||
      (inv.customer_name ?? '').toLowerCase().includes(q)
    return matchStatus && matchQuery
  })
})

const formatRp = (val: number) =>
  new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(val || 0)

const formatDate = (iso: string) =>
  new Date(iso).toLocaleString(locale.value === 'en' ? 'en-US' : 'id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })

const fetchHistory = async () => {
  loading.value = true
  errorMsg.value = ''
  const { data, error } = await supabase
    .from('invoices')
    .select('id, customer_name, payment_method, status, total_amount, paid_at, created_at')
    .in('status', ['paid', 'void'])
    .order('created_at', { ascending: false })
    .limit(150)

  if (error) {
    errorMsg.value = error.message
  } else {
    invoices.value = (data ?? []) as InvoiceRow[]
  }
  loading.value = false
}

const openReceipt = async (inv: InvoiceRow) => {
  const { data: items, error } = await supabase
    .from('invoice_items')
    .select('*')
    .eq('invoice_id', inv.id)

  if (error) {
    errorMsg.value = error.message
    return
  }

  const mappedItems = (items ?? []).map((it: any) => ({
    item_type: it.item_type,
    reference_id: it.reference_id,
    description: it.description,
    unit: it.item_type === 'service' ? 'service' : it.item_type === 'medicine' ? 'ml' : 'pcs',
    qty: Number(it.qty),
    unit_price: Number(it.unit_price),
    subtotal: Number(it.subtotal),
  }))

  const subtotal = mappedItems.reduce((sum, i) => sum + i.subtotal, 0)
  const total = Number(inv.total_amount)

  selectedInvoice.value = {
    id: inv.id,
    customer_name: inv.customer_name || text.value.walkIn,
    items: mappedItems,
    subtotal,
    discount_total: Math.max(0, subtotal - total),
    total,
    payment_method: (inv.payment_method as 'cash' | 'qris' | 'transfer' | 'card') || 'cash',
    received: total,
    change: 0,
    paid_at: inv.paid_at || inv.created_at,
  }
}

const handleVoid = async (inv: InvoiceRow) => {
  const reason = window.prompt(
    `${text.value.voidPrompt}\n\n${shortInv(inv.id)} - ${inv.customer_name || text.value.walkIn} (${formatRp(inv.total_amount)})`,
    text.value.voidDefaultReason
  )
  if (reason === null) return

  voidingId.value = inv.id
  errorMsg.value = ''
  successMsg.value = ''
  try {
    const { error } = await supabase.rpc('void_invoice', {
      p_invoice_id: inv.id,
      p_reason: reason.trim() || text.value.voidDefaultReason,
      p_voided_by: 'cashier',
    })
    if (error) throw error
    successMsg.value = `${shortInv(inv.id)}: ${text.value.voidSuccess}`
    await fetchHistory()
  } catch (err: any) {
    errorMsg.value = err.message || 'Gagal membatalkan invoice'
  } finally {
    voidingId.value = null
  }
}

onMounted(fetchHistory)
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
      <div>
        <h1 class="text-2xl font-semibold tracking-tight">{{ text.title }}</h1>
        <p class="text-sm text-muted-foreground">{{ text.subtitle }}</p>
      </div>
      <div class="flex items-center gap-2">
        <div class="relative w-64">
          <Search class="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input v-model="search" :placeholder="text.searchPlaceholder" class="pl-8" />
        </div>
        <Button variant="outline" size="sm" class="gap-2" :disabled="loading" @click="fetchHistory">
          <RefreshCw class="h-4 w-4" :class="loading ? 'animate-spin' : ''" />
          <span>{{ text.refresh }}</span>
        </Button>
      </div>
    </div>

    <div class="inline-flex rounded-md border border-border p-1 bg-muted/40 w-fit">
      <button
        @click="statusFilter = 'paid'"
        class="px-3 py-1.5 text-sm font-medium rounded-sm transition-colors"
        :class="statusFilter === 'paid' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'"
      >
        {{ text.tabPaid }}
      </button>
      <button
        @click="statusFilter = 'void'"
        class="px-3 py-1.5 text-sm font-medium rounded-sm transition-colors"
        :class="statusFilter === 'void' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'"
      >
        {{ text.tabVoid }}
      </button>
    </div>

    <Card>
      <CardHeader class="pb-2">
        <CardTitle class="text-base">{{ statusFilter === 'paid' ? text.tabPaid : text.tabVoid }}</CardTitle>
      </CardHeader>
      <CardContent>
        <div v-if="errorMsg" class="fixed top-4 right-4 z-50 max-w-sm rounded-lg border border-destructive/40 bg-destructive text-destructive-foreground px-4 py-3 text-sm shadow-lg flex items-start gap-3"><span class="flex-1">{{ errorMsg }}</span><button @click="errorMsg = ''" class="font-bold opacity-80 hover:opacity-100">✕</button></div>
        <div v-if="successMsg" class="fixed top-4 right-4 z-50 max-w-sm rounded-lg border border-border bg-primary text-primary-foreground px-4 py-3 text-sm shadow-lg flex items-start gap-3"><span class="flex-1">{{ successMsg }}</span><button @click="successMsg = ''" class="font-bold opacity-80 hover:opacity-100">✕</button></div>

        <div v-if="!loading && filteredInvoices.length === 0" class="py-10 text-center text-sm text-muted-foreground">
          {{ text.empty }}
        </div>

        <div v-else class="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{{ text.colNo }}</TableHead>
                <TableHead>{{ text.colCustomer }}</TableHead>
                <TableHead>{{ text.colMethod }}</TableHead>
                <TableHead>{{ text.colStatus }}</TableHead>
                <TableHead>{{ text.colTotal }}</TableHead>
                <TableHead>{{ text.colDate }}</TableHead>
                <TableHead class="text-right">{{ text.colAction }}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow v-for="inv in filteredInvoices" :key="inv.id">
                <TableCell class="font-mono text-xs font-medium">{{ shortInv(inv.id) }}</TableCell>
                <TableCell>{{ inv.customer_name || text.walkIn }}</TableCell>
                <TableCell>
                  <Badge variant="secondary" class="uppercase text-[11px]">
                    {{ inv.payment_method || '-' }}
                  </Badge>
                </TableCell>
                <TableCell>
                  <Badge :variant="inv.status === 'void' ? 'destructive' : 'outline'" class="uppercase text-[10px]">
                    {{ inv.status }}
                  </Badge>
                </TableCell>
                <TableCell class="font-semibold" :class="inv.status === 'void' ? 'line-through text-muted-foreground' : ''">
                  {{ formatRp(inv.total_amount) }}
                </TableCell>
                <TableCell class="text-sm text-muted-foreground">{{ formatDate(inv.paid_at || inv.created_at) }}</TableCell>
                <TableCell class="text-right space-x-1.5 whitespace-nowrap">
                  <Button size="sm" variant="outline" class="gap-1.5" @click="openReceipt(inv)">
                    <Printer class="h-3.5 w-3.5" />
                    <span>{{ text.reprint }}</span>
                  </Button>
                  <Button
                    v-if="inv.status === 'paid'"
                    size="sm"
                    variant="outline"
                    class="gap-1.5 text-destructive hover:text-destructive"
                    :disabled="voidingId === inv.id"
                    @click="handleVoid(inv)"
                  >
                    <Ban class="h-3.5 w-3.5" />
                    <span>{{ voidingId === inv.id ? '...' : text.voidBtn }}</span>
                  </Button>
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>

    <ReceiptModal :invoice="selectedInvoice" @close="selectedInvoice = null" />
  </div>
</template>

