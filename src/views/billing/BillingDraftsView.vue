<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { supabase } from '@/lib/supabase'
import { invalidateCache } from '@/lib/globalCache'
import { useActiveBranch } from '@/composables/useActiveBranch'
import { useI18n } from '@/composables/useI18n'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { ArrowRight, Ban, RefreshCw, Trash2, X } from 'lucide-vue-next'

interface InvoiceRow {
  id: string
  branch_id?: string
  customer_name: string | null
  status: 'draft' | 'unpaid' | 'partial'
  total_amount: number
  paid_amount: number
  balance_due: number
  created_at: string
}

const router = useRouter()
const { locale } = useI18n()
const { activeBranchId, activeBranch } = useActiveBranch()

const loading = ref(false)
const voidingId = ref<string | null>(null)
const statusFilter = ref<'all' | 'partial' | 'draft'>('all')
const invoices = ref<InvoiceRow[]>([])
const errorMsg = ref('')
const successMsg = ref('')
let successTimer: ReturnType<typeof setTimeout> | null = null
let fetchSeq = 0

const showSuccess = (msg: string) => {
  successMsg.value = msg
  if (successTimer) clearTimeout(successTimer)
  successTimer = setTimeout(() => {
    successMsg.value = ''
  }, 4000)
}

const text = computed(() =>
  locale.value === 'en'
    ? {
        title: 'Clinic Drafts, Hold & DP Bills',
        subtitle: `Unpaid invoices from medical visits, held bills, and partial DP reservations — Outlet: ${activeBranch.value.name}.`,
        refresh: 'Refresh',
        tabAll: 'All',
        tabPartial: 'DP / Partial',
        tabDraft: 'Draft / Hold',
        empty: `No pending drafts or DP invoices found at ${activeBranch.value.name}.`,
        colNo: 'Invoice ID',
        colCustomer: 'Customer',
        colStatus: 'Status',
        colTotal: 'Total',
        colPaid: 'DP Paid',
        colDue: 'Balance Due',
        colDate: 'Date',
        colAction: 'Action',
        resume: 'Open in POS',
        settle: 'Settle in POS',
        walkIn: 'Walk-in Customer',
        confirmDelete: 'Delete this draft invoice?',
        deleteSuccess: 'Draft deleted.',
        voidPrompt: 'Reason for voiding this DP invoice:',
        voidDefaultReason: 'Reservation cancelled',
        voidSuccess: 'DP invoice voided.',
      }
    : {
        title: 'Tagihan Klinik, Draft & DP',
        subtitle: `Daftar tagihan belum lunas dari rekam medis, transaksi hold, dan reservasi DP — Outlet: ${activeBranch.value.name}.`,
        refresh: 'Muat Ulang',
        tabAll: 'Semua',
        tabPartial: 'DP / Belum Lunas',
        tabDraft: 'Draft / Hold',
        empty: `Tidak ada tagihan draft atau DP aktif di ${activeBranch.value.name}.`,
        colNo: 'ID Invoice',
        colCustomer: 'Pelanggan',
        colStatus: 'Status',
        colTotal: 'Total',
        colPaid: 'DP Masuk',
        colDue: 'Sisa Tagihan',
        colDate: 'Tanggal',
        colAction: 'Aksi',
        resume: 'Buka di Kasir',
        settle: 'Lunasi',
        walkIn: 'Pelanggan Umum',
        confirmDelete: 'Hapus draft tagihan ini?',
        deleteSuccess: 'Draft berhasil dihapus.',
        voidPrompt: 'Alasan membatalkan invoice DP ini:',
        voidDefaultReason: 'Reservasi dibatalkan',
        voidSuccess: 'Invoice DP berhasil dibatalkan (void).',
      }
)

const shortInv = (id: string) => `INV-${id.slice(0, 8).toUpperCase()}`

const filteredInvoices = computed(() => {
  if (statusFilter.value === 'all') return invoices.value
  if (statusFilter.value === 'partial') return invoices.value.filter((i) => i.status === 'partial')
  return invoices.value.filter((i) => i.status === 'draft' || i.status === 'unpaid')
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

const fetchDrafts = async () => {
  const seq = ++fetchSeq
  const branch = activeBranchId.value
  loading.value = true
  errorMsg.value = ''
  try {
    const { data, error } = await supabase
      .from('invoices')
      .select('id, branch_id, customer_name, status, total_amount, paid_amount, balance_due, created_at')
      .eq('branch_id', branch)
      .in('status', ['draft', 'unpaid', 'partial'])
      .order('created_at', { ascending: false })

    if (seq !== fetchSeq) return
    if (error) throw error

    invoices.value = ((data ?? []) as any[]).map((r) => ({
      ...r,
      paid_amount: Number(r.paid_amount ?? 0),
      balance_due: Number(
        r.balance_due ?? Math.max(0, Number(r.total_amount ?? 0) - Number(r.paid_amount ?? 0))
      ),
    }))
  } catch (err: any) {
    if (seq !== fetchSeq) return
    errorMsg.value = err?.message || 'Gagal memuat daftar tagihan draft.'
  } finally {
    if (seq === fetchSeq) loading.value = false
  }
}

const openInPos = (id: string) => {
  router.push({ path: '/billing/pos', query: { invoice_id: id } })
}

const deleteDraft = async (id: string) => {
  if (!confirm(text.value.confirmDelete)) return
  const branch = activeBranchId.value
  errorMsg.value = ''
  try {
    const { error: delItemsErr } = await supabase
      .from('invoice_items')
      .delete()
      .eq('invoice_id', id)
      .eq('branch_id', branch)
    if (delItemsErr) throw delItemsErr

    const { error } = await supabase
      .from('invoices')
      .delete()
      .eq('id', id)
      .eq('branch_id', branch)
      .in('status', ['draft', 'unpaid'])
    if (error) throw error

    invoices.value = invoices.value.filter((i) => i.id !== id)
    showSuccess(text.value.deleteSuccess)
  } catch (err: any) {
    errorMsg.value = err?.message || 'Gagal menghapus draft tagihan.'
  }
}

const voidDpInvoice = async (inv: InvoiceRow) => {
  const reason = window.prompt(
    `${text.value.voidPrompt}\n\n${shortInv(inv.id)} - ${inv.customer_name || text.value.walkIn} (DP ${formatRp(inv.paid_amount)})`,
    text.value.voidDefaultReason
  )
  if (reason === null) return

  const branch = inv.branch_id || activeBranchId.value
  voidingId.value = inv.id
  errorMsg.value = ''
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
    showSuccess(`${shortInv(inv.id)}: ${text.value.voidSuccess}`)
    await fetchDrafts()
  } catch (err: any) {
    errorMsg.value = err?.message || 'Gagal membatalkan invoice DP'
  } finally {
    voidingId.value = null
  }
}

watch(activeBranchId, () => {
  statusFilter.value = 'all'
  voidingId.value = null
  invoices.value = []
  fetchDrafts()
})

onMounted(fetchDrafts)
</script>

<template>
  <div class="space-y-4">
    <!-- Toast Notifications -->
    <div
      v-if="errorMsg"
      class="fixed top-4 right-4 z-50 max-w-sm rounded-lg border border-destructive/40 bg-destructive text-destructive-foreground px-4 py-3 text-sm shadow-lg flex items-start gap-3"
    >
      <span class="flex-1 break-words">{{ errorMsg }}</span>
      <button type="button" @click="errorMsg = ''"><X class="h-4 w-4" /></button>
    </div>
    <div
      v-if="successMsg"
      class="fixed top-4 right-4 z-50 max-w-sm rounded-lg border border-border bg-primary text-primary-foreground px-4 py-3 text-sm shadow-lg flex items-start gap-3"
    >
      <span class="flex-1 break-words">{{ successMsg }}</span>
      <button type="button" @click="successMsg = ''"><X class="h-4 w-4" /></button>
    </div>

    <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
      <div>
        <h1 class="text-2xl font-semibold tracking-tight">{{ text.title }}</h1>
        <p class="text-sm text-muted-foreground">{{ text.subtitle }}</p>
      </div>
      <Button variant="outline" size="sm" class="gap-2 self-start" :disabled="loading" @click="fetchDrafts">
        <RefreshCw class="h-4 w-4" :class="loading ? 'animate-spin' : ''" />
        <span>{{ text.refresh }}</span>
      </Button>
    </div>

    <div class="inline-flex rounded-md border border-border p-1 bg-muted/40 w-fit">
      <button
        type="button"
        class="px-3 py-1.5 text-sm font-medium rounded-sm transition-colors"
        :class="statusFilter === 'all' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'"
        @click="statusFilter = 'all'"
      >
        {{ text.tabAll }} ({{ invoices.length }})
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
        :class="statusFilter === 'draft' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'"
        @click="statusFilter = 'draft'"
      >
        {{ text.tabDraft }} ({{ invoices.filter((i) => i.status !== 'partial').length }})
      </button>
    </div>

    <Card>
      <CardHeader class="pb-2">
        <CardTitle class="text-base">
          {{ text.title }}
          <span class="text-xs font-normal text-muted-foreground">— {{ activeBranch.name }}</span>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div v-if="!loading && filteredInvoices.length === 0" class="py-10 text-center text-sm text-muted-foreground">
          {{ text.empty }}
        </div>

        <div v-else class="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{{ text.colNo }}</TableHead>
                <TableHead>{{ text.colCustomer }}</TableHead>
                <TableHead>{{ text.colStatus }}</TableHead>
                <TableHead>{{ text.colTotal }}</TableHead>
                <TableHead>{{ text.colPaid }}</TableHead>
                <TableHead>{{ text.colDue }}</TableHead>
                <TableHead>{{ text.colDate }}</TableHead>
                <TableHead class="text-right">{{ text.colAction }}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow v-for="inv in filteredInvoices" :key="inv.id">
                <TableCell class="font-mono text-xs font-medium">{{ shortInv(inv.id) }}</TableCell>
                <TableCell>{{ inv.customer_name || text.walkIn }}</TableCell>
                <TableCell>
                  <Badge
                    variant="outline"
                    class="uppercase text-[11px]"
                    :class="inv.status === 'partial' ? 'border-amber-500/50 bg-amber-500/10 text-amber-600 dark:text-amber-400' : 'bg-accent text-accent-foreground border-border'"
                  >
                    {{ inv.status === 'partial' ? 'DP' : inv.status }}
                  </Badge>
                </TableCell>
                <TableCell class="font-medium">{{ formatRp(inv.total_amount) }}</TableCell>
                <TableCell class="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                  {{ inv.paid_amount > 0 ? formatRp(inv.paid_amount) : '-' }}
                </TableCell>
                <TableCell class="font-semibold" :class="inv.status === 'partial' ? 'text-amber-600 dark:text-amber-400' : ''">
                  {{ formatRp(inv.balance_due) }}
                </TableCell>
                <TableCell class="text-sm text-muted-foreground whitespace-nowrap">{{ formatDate(inv.created_at) }}</TableCell>
                <TableCell class="text-right">
                  <div class="flex justify-end gap-2">
                    <Button size="sm" variant="default" class="gap-1.5" @click="openInPos(inv.id)">
                      <span>{{ inv.status === 'partial' ? text.settle : text.resume }}</span>
                      <ArrowRight class="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      v-if="inv.status === 'partial'"
                      size="sm"
                      variant="outline"
                      class="gap-1 text-destructive hover:text-destructive"
                      :disabled="voidingId === inv.id"
                      @click="voidDpInvoice(inv)"
                    >
                      <Ban class="h-3.5 w-3.5" />
                      <span>Void</span>
                    </Button>
                    <Button v-else size="sm" variant="outline" @click="deleteDraft(inv.id)">
                      <Trash2 class="h-4 w-4 text-destructive" />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  </div>
</template>