<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { useRouter } from 'vue-router'
import { supabase } from '@/lib/supabase'
import { invalidateCache } from '@/lib/globalCache'
import { useActiveBranch } from '@/composables/useActiveBranch'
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
import { RefreshCw, Search, Printer, Ban, ArrowRight } from 'lucide-vue-next'

interface InvoiceRow {
  id: string
  branch_id?: string
  customer_name: string | null
  payment_method: string | null
  status: string
  total_amount: number
  paid_amount: number
  balance_due: number
  paid_at: string | null
  created_at: string
}

const router = useRouter()
const { locale } = useI18n()
const { activeBranchId, activeBranch } = useActiveBranch()

const loading = ref(false)
const voidingId = ref<string | null>(null)
const statusFilter = ref<'paid' | 'partial' | 'void'>('paid')
const search = ref('')
const invoices = ref<InvoiceRow[]>([])
const errorMsg = ref('')
const successMsg = ref('')
const selectedInvoice = ref<CompletedInvoice | null>(null)
let fetchSeq = 0

const text = computed(() =>
  locale.value === 'en'
    ? {
        title: 'Transaction History',
        subtitle: `Completed, DP/partial & voided invoices, reprint PDF / PNG & WhatsApp receipts — Outlet: ${activeBranch.value.name}.`,
        searchPlaceholder: 'Search invoice ID or customer...',
        refresh: 'Refresh',
        tabPaid: 'Paid',
        tabPartial: 'DP (Unsettled)',
        tabVoid: 'Voided',
        empty: `No transactions found at ${activeBranch.value.name}.`,
        colNo: 'Invoice ID',
        colCustomer: 'Customer',
        colMethod: 'Payment',
        colStatus: 'Status',
        colTotal: 'Total',
        colDate: 'Date',
        colAction: 'Actions',
        reprint: 'Receipt',
        settle: 'Settle',
        voidBtn: 'Void',
        walkIn: 'Walk-in Customer',
        voidPrompt: 'Enter reason for voiding this invoice (stock will be returned if already paid):',
        voidDefaultReason: 'Cashier input error',
        voidSuccess: 'Invoice voided successfully.',
      }
    : {
        title: 'Riwayat Transaksi',
        subtitle: `Daftar invoice lunas, DP belum lunas & batal, cetak ulang struk dan kirim WhatsApp — Outlet: ${activeBranch.value.name}.`,
        searchPlaceholder: 'Cari ID invoice atau nama pelanggan...',
        refresh: 'Muat Ulang',
        tabPaid: 'Lunas',
        tabPartial: 'DP (Belum Lunas)',
        tabVoid: 'Dibatalkan (Void)',
        empty: `Belum ada transaksi di ${activeBranch.value.name}.`,
        colNo: 'ID Invoice',
        colCustomer: 'Pelanggan',
        colMethod: 'Pembayaran',
        colStatus: 'Status',
        colTotal: 'Total',
        colDate: 'Tanggal',
        colAction: 'Aksi',
        reprint: 'Struk',
        settle: 'Lunasi',
        voidBtn: 'Void',
        walkIn: 'Pelanggan Umum',
        voidPrompt: 'Masukkan alasan pembatalan nota (stok dikembalikan jika nota sudah lunas):',
        voidDefaultReason: 'Salah input kasir',
        voidSuccess: 'Invoice berhasil dibatalkan.',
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
  const seq = ++fetchSeq
  const branch = activeBranchId.value
  loading.value = true
  errorMsg.value = ''
  try {
    const { data, error } = await supabase
      .from('invoices')
      .select('id, branch_id, customer_name, payment_method, status, total_amount, paid_amount, balance_due, paid_at, created_at')
      .eq('branch_id', branch)
      .in('status', ['paid', 'partial', 'void'])
      .order('created_at', { ascending: false })
      .limit(150)

    if (seq !== fetchSeq) return
    if (error) throw error

    invoices.value = ((data ?? []) as any[]).map((r) => ({
      ...r,
      paid_amount: Number(r.paid_amount ?? (r.status === 'paid' ? r.total_amount : 0)),
      balance_due: Number(
        r.balance_due ??
          (r.status === 'partial'
            ? Math.max(0, Number(r.total_amount ?? 0) - Number(r.paid_amount ?? 0))
            : 0)
      ),
    }))
  } catch (err: any) {
    if (seq !== fetchSeq) return
    errorMsg.value = err?.message || 'Gagal memuat riwayat transaksi.'
  } finally {
    if (seq === fetchSeq) loading.value = false
  }
}

const openInPos = (id: string) => {
  router.push({ path: '/billing/pos', query: { invoice_id: id } })
}

const openReceipt = async (inv: InvoiceRow) => {
  const branch = inv.branch_id || activeBranchId.value
  errorMsg.value = ''
  try {
    const [itemsRes, payRes] = await Promise.all([
      supabase
        .from('invoice_items')
        .select('*')
        .eq('invoice_id', inv.id)
        .eq('branch_id', branch),
      supabase
        .from('invoice_payments')
        .select('*')
        .eq('invoice_id', inv.id)
        .eq('branch_id', branch)
        .order('created_at', { ascending: true }),
    ])

    if (branch !== activeBranchId.value) return
    if (itemsRes.error) throw itemsRes.error
    if (payRes.error) throw payRes.error

    const mappedItems = (itemsRes.data ?? []).map((it: any) => ({
      item_type: it.item_type,
      reference_id: it.reference_id,
      description: it.description,
      unit: it.item_type === 'service' ? 'service' : it.item_type === 'medicine' ? 'ml' : 'pcs',
      qty: Number(it.qty),
      unit_price: Number(it.unit_price),
      subtotal: Number(it.subtotal),
    }))

    const payments = (payRes.data ?? []) as any[]
    const lastPay = payments.length > 0 ? payments[payments.length - 1] : null
    const totalPaid = payments.reduce((s, p) => s + Number(p.amount || 0), 0) || inv.paid_amount
    const lastPayAmount = lastPay ? Number(lastPay.amount || 0) : totalPaid
    const paidBefore = Math.max(0, totalPaid - lastPayAmount)

    const subtotal = mappedItems.reduce((sum, i) => sum + i.subtotal, 0)
    const total = Number(inv.total_amount)
    const isPartial = inv.status === 'partial'
    const isSettlement = !isPartial && lastPay?.payment_type === 'settlement'

    selectedInvoice.value = {
      id: inv.id,
      customer_name: inv.customer_name || text.value.walkIn,
      items: mappedItems,
      subtotal,
      discount_total: Math.max(0, subtotal - total),
      total,
      payment_method: (lastPay?.payment_method || inv.payment_method || 'cash') as
        | 'cash'
        | 'qris'
        | 'transfer'
        | 'card',
      received: lastPay ? Number(lastPay.received_amount || lastPayAmount) : total,
      change: lastPay ? Number(lastPay.change_amount || 0) : 0,
      paid_at: lastPay?.created_at || inv.paid_at || inv.created_at,
      payment_mode: isPartial ? 'deposit' : isSettlement ? 'settlement' : 'full',
      paid_before: paidBefore,
      payment_amount: lastPayAmount,
      total_paid: totalPaid,
      remaining_balance: isPartial ? Math.max(0, total - totalPaid) : 0,
      cashier_name: lastPay?.created_by || 'kasir',
      notes: lastPay?.notes || undefined,
    }
  } catch (err: any) {
    if (branch !== activeBranchId.value) return
    errorMsg.value = err?.message || 'Gagal memuat detail struk.'
  }
}

const handleVoid = async (inv: InvoiceRow) => {
  const reason = window.prompt(
    `${text.value.voidPrompt}\n\n${shortInv(inv.id)} - ${inv.customer_name || text.value.walkIn} (${formatRp(inv.total_amount)})`,
    text.value.voidDefaultReason
  )
  if (reason === null) return

  const branch = inv.branch_id || activeBranchId.value
  voidingId.value = inv.id
  errorMsg.value = ''
  successMsg.value = ''
  try {
    const { error } = await supabase.rpc('void_invoice', {
      p_invoice_id: inv.id,
      p_reason: reason.trim() || text.value.voidDefaultReason,
      p_voided_by: 'cashier',
      p_branch_id: branch,
    })
    if (error) throw error
    invalidateCache(`finance:${branch}:`)
    invalidateCache(`products:${branch}:catalog`)
    if (branch === activeBranchId.value) {
      successMsg.value = `${shortInv(inv.id)}: ${text.value.voidSuccess}`
      await fetchHistory()
    }
  } catch (err: any) {
    if (branch === activeBranchId.value) {
      errorMsg.value = err?.message || 'Gagal membatalkan invoice'
    }
  } finally {
    if (voidingId.value === inv.id) voidingId.value = null
  }
}

watch(activeBranchId, () => {
  selectedInvoice.value = null
  voidingId.value = null
  statusFilter.value = 'paid'
  search.value = ''
  invoices.value = []
  errorMsg.value = ''
  successMsg.value = ''
  fetchHistory()
})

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
        type="button"
        class="px-3 py-1.5 text-sm font-medium rounded-sm transition-colors"
        :class="statusFilter === 'paid' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'"
        @click="statusFilter = 'paid'"
      >
        {{ text.tabPaid }}
      </button>
      <button
        type="button"
        class="px-3 py-1.5 text-sm font-medium rounded-sm transition-colors"
        :class="statusFilter === 'partial' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'"
        @click="statusFilter = 'partial'"
      >
        {{ text.tabPartial }} ({{ invoices.filter((i) => i.status === 'partial').length }})
      </button>
      <button
        type="button"
        class="px-3 py-1.5 text-sm font-medium rounded-sm transition-colors"
        :class="statusFilter === 'void' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'"
        @click="statusFilter = 'void'"
      >
        {{ text.tabVoid }}
      </button>
    </div>

    <Card>
      <CardHeader class="pb-2">
        <CardTitle class="text-base">
          {{ statusFilter === 'paid' ? text.tabPaid : statusFilter === 'partial' ? text.tabPartial : text.tabVoid }}
          <span class="text-xs font-normal text-muted-foreground">— {{ activeBranch.name }}</span>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div v-if="errorMsg" class="fixed top-4 right-4 z-50 max-w-sm rounded-lg border border-destructive/40 bg-destructive text-destructive-foreground px-4 py-3 text-sm shadow-lg flex items-start gap-3">
          <span class="flex-1">{{ errorMsg }}</span>
          <button type="button" class="font-bold opacity-80 hover:opacity-100" @click="errorMsg = ''">✕</button>
        </div>
        <div v-if="successMsg" class="fixed top-4 right-4 z-50 max-w-sm rounded-lg border border-border bg-primary text-primary-foreground px-4 py-3 text-sm shadow-lg flex items-start gap-3">
          <span class="flex-1">{{ successMsg }}</span>
          <button type="button" class="font-bold opacity-80 hover:opacity-100" @click="successMsg = ''">✕</button>
        </div>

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
                  <Badge
                    :variant="inv.status === 'void' ? 'destructive' : 'outline'"
                    class="uppercase text-[10px]"
                    :class="inv.status === 'partial' ? 'border-amber-500/50 bg-amber-500/10 text-amber-600 dark:text-amber-400' : ''"
                  >
                    {{ inv.status === 'partial' ? 'DP' : inv.status }}
                  </Badge>
                </TableCell>
                <TableCell>
                  <div class="font-semibold" :class="inv.status === 'void' ? 'line-through text-muted-foreground' : ''">
                    {{ formatRp(inv.total_amount) }}
                  </div>
                  <div v-if="inv.status === 'partial'" class="text-[11px] text-amber-600 dark:text-amber-400">
                    DP {{ formatRp(inv.paid_amount) }} · Sisa {{ formatRp(inv.balance_due) }}
                  </div>
                </TableCell>
                <TableCell class="text-sm text-muted-foreground whitespace-nowrap">{{ formatDate(inv.paid_at || inv.created_at) }}</TableCell>
                <TableCell class="text-right space-x-1.5 whitespace-nowrap">
                  <Button v-if="inv.status === 'partial'" size="sm" variant="default" class="gap-1" @click="openInPos(inv.id)">
                    <span>{{ text.settle }}</span>
                    <ArrowRight class="h-3.5 w-3.5" />
                  </Button>
                  <Button size="sm" variant="outline" class="gap-1.5" @click="openReceipt(inv)">
                    <Printer class="h-3.5 w-3.5" />
                    <span>{{ text.reprint }}</span>
                  </Button>
                  <Button
                    v-if="inv.status === 'paid' || inv.status === 'partial'"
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