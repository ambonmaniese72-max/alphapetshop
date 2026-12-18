<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { supabase } from '@/lib/supabase'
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
import { RefreshCw, ArrowRight, Trash2 } from 'lucide-vue-next'

interface InvoiceRow {
  id: string
  invoice_number: string
  customer_name: string | null
  customer_phone: string | null
  status: string
  total_amount: number
  created_at: string
}

const router = useRouter()
const { locale } = useI18n()

const loading = ref(false)
const invoices = ref<InvoiceRow[]>([])
const errorMsg = ref('')

const text = computed(() =>
  locale.value === 'en'
    ? {
        title: 'Clinic Drafts & Hold Bills',
        subtitle: 'Unpaid invoices from medical visits and held transactions.',
        refresh: 'Refresh',
        empty: 'No draft or unpaid invoices found.',
        colNo: 'Invoice No.',
        colCustomer: 'Customer',
        colStatus: 'Status',
        colTotal: 'Total',
        colDate: 'Date',
        colAction: 'Action',
        resume: 'Open in POS',
        walkIn: 'Walk-in Customer',
        confirmDelete: 'Delete this draft invoice?',
      }
    : {
        title: 'Tagihan Klinik (Draft & Hold)',
        subtitle: 'Daftar tagihan belum lunas dari rekam medis dan transaksi yang ditahan.',
        refresh: 'Muat Ulang',
        empty: 'Tidak ada tagihan draft atau belum lunas.',
        colNo: 'No. Invoice',
        colCustomer: 'Pelanggan',
        colStatus: 'Status',
        colTotal: 'Total',
        colDate: 'Tanggal',
        colAction: 'Aksi',
        resume: 'Buka di Kasir',
        walkIn: 'Pelanggan Umum',
        confirmDelete: 'Hapus draft tagihan ini?',
      }
)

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
  loading.value = true
  errorMsg.value = ''
  const { data, error } = await supabase
    .from('invoices')
    .select('id, invoice_number, customer_name, customer_phone, status, total_amount, created_at')
    .in('status', ['draft', 'unpaid'])
    .order('created_at', { ascending: false })

  if (error) {
    errorMsg.value = error.message
  } else {
    invoices.value = (data ?? []) as InvoiceRow[]
  }
  loading.value = false
}

const openInPos = (id: string) => {
  router.push({ path: '/billing/pos', query: { invoice_id: id } })
}

const deleteDraft = async (id: string) => {
  if (!confirm(text.value.confirmDelete)) return
  const { error } = await supabase.from('invoices').delete().eq('id', id)
  if (!error) {
    invoices.value = invoices.value.filter((i) => i.id !== id)
  }
}

onMounted(fetchDrafts)
</script>

<template>
  <div class="space-y-4">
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

    <Card>
      <CardHeader class="pb-2">
        <CardTitle class="text-base">{{ text.title }}</CardTitle>
      </CardHeader>
      <CardContent>
        <p v-if="errorMsg" class="text-sm text-destructive mb-3">{{ errorMsg }}</p>

        <div v-if="!loading && invoices.length === 0" class="py-10 text-center text-sm text-muted-foreground">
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
                <TableHead>{{ text.colDate }}</TableHead>
                <TableHead class="text-right">{{ text.colAction }}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow v-for="inv in invoices" :key="inv.id">
                <TableCell class="font-medium">{{ inv.invoice_number }}</TableCell>
                <TableCell>
                  <div>{{ inv.customer_name || text.walkIn }}</div>
                  <div v-if="inv.customer_phone" class="text-xs text-muted-foreground">{{ inv.customer_phone }}</div>
                </TableCell>
                <TableCell>
                  <Badge variant="outline" class="uppercase text-[11px] bg-accent text-accent-foreground border-border">
                    {{ inv.status }}
                  </Badge>
                </TableCell>
                <TableCell class="font-semibold">{{ formatRp(inv.total_amount) }}</TableCell>
                <TableCell class="text-sm text-muted-foreground">{{ formatDate(inv.created_at) }}</TableCell>
                <TableCell class="text-right">
                  <div class="flex justify-end gap-2">
                    <Button size="sm" variant="default" class="gap-1.5" @click="openInPos(inv.id)">
                      <span>{{ text.resume }}</span>
                      <ArrowRight class="h-3.5 w-3.5" />
                    </Button>
                    <Button size="sm" variant="outline" @click="deleteDraft(inv.id)">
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
