<script setup lang="ts">
import {
  ChevronDown,
  ChevronRight,
  PackageMinus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-vue-next'
import { useStockWaste } from '@/composables/useStockWaste'
import { WASTE_REASON_LABELS, WASTE_REASON_OPTIONS } from '@/types/inventory'
import InventoryItemPicker from '@/components/inventory/InventoryItemPicker.vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

const {
  activeBranch,
  loading,
  saving,
  errorMsg,
  successMsg,
  catalog,
  entries,
  itemsCache,
  loadingItemsId,
  expandedId,
  wasteDate,
  reason,
  notes,
  draftItems,
  fetchAll,
  toggleExpand,
  addDraftItem,
  removeDraftItem,
  submitWaste,
} = useStockWaste()

const formatDate = (dateStr: string) =>
  new Date(`${dateStr}T00:00:00`).toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
</script>

<template>
  <div class="space-y-6">
    <!-- Toast Notifications -->
    <div
      v-if="errorMsg"
      class="fixed top-4 right-4 z-[60] max-w-md rounded-lg border border-destructive/40 bg-destructive text-destructive-foreground px-4 py-3 text-sm shadow-lg flex items-start gap-3"
    >
      <span class="flex-1 break-words">{{ errorMsg }}</span>
      <button type="button" @click="errorMsg = ''">
        <X class="h-4 w-4" />
      </button>
    </div>
    <div
      v-if="successMsg"
      class="fixed top-4 right-4 z-[60] max-w-md rounded-lg border border-border bg-primary text-primary-foreground px-4 py-3 text-sm shadow-lg flex items-start gap-3"
    >
      <span class="flex-1 break-words">{{ successMsg }}</span>
      <button type="button" @click="successMsg = ''">
        <X class="h-4 w-4" />
      </button>
    </div>

    <!-- Header -->
    <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
      <div>
        <h1 class="text-2xl font-semibold tracking-tight">Stok Terbuang</h1>
        <p class="text-sm text-muted-foreground">
          Catat barang rusak, pecah, atau kedaluwarsa untuk mengurangi stok —
          Outlet: <strong class="text-foreground">{{ activeBranch.name }}</strong>.
        </p>
      </div>
      <Button variant="outline" size="sm" class="gap-1.5 w-fit" :disabled="loading" @click="fetchAll">
        <RefreshCw class="h-4 w-4" :class="loading ? 'animate-spin' : ''" />
        Muat Ulang
      </Button>
    </div>

    <!-- Form Stok Terbuang -->
    <Card>
      <CardHeader class="pb-3 border-b border-border">
        <CardTitle class="text-base flex items-center gap-2">
          <PackageMinus class="h-4 w-4 text-destructive" />
          <span>Catat Stok Terbuang Baru</span>
        </CardTitle>
      </CardHeader>
      <CardContent class="p-4 space-y-4">
        <div class="grid gap-3 sm:grid-cols-3">
          <div class="space-y-1">
            <label class="text-xs font-medium">Tanggal Kejadian</label>
            <Input v-model="wasteDate" type="date" :disabled="saving" />
          </div>
          <div class="space-y-1">
            <label class="text-xs font-medium">Alasan Utama *</label>
            <select
              v-model="reason"
              class="w-full h-9 rounded-md border border-input bg-background px-3 text-sm"
              :disabled="saving"
            >
              <option v-for="opt in WASTE_REASON_OPTIONS" :key="opt.value" :value="opt.value">
                {{ opt.label }}
              </option>
            </select>
          </div>
          <div class="space-y-1">
            <label class="text-xs font-medium">Catatan Umum</label>
            <Input v-model="notes" placeholder="opsional (cth: rak gudang bocor)" :disabled="saving" />
          </div>
        </div>

        <div class="space-y-2 pt-2 border-t border-border">
          <p class="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Pilih Barang yang Terbuang (Retail / Obat Klinik)
          </p>
          <InventoryItemPicker :items="catalog" :disabled="saving || loading" @select="addDraftItem" />
        </div>

        <div v-if="draftItems.length > 0" class="rounded-md border border-border overflow-x-auto">
          <table class="w-full text-sm">
            <thead class="border-b border-border bg-muted/40 text-xs text-muted-foreground">
              <tr>
                <th class="text-left font-medium px-3 py-2">Barang</th>
                <th class="text-left font-medium px-3 py-2">Jenis</th>
                <th class="text-right font-medium px-3 py-2">Stok Tersedia</th>
                <th class="text-right font-medium px-3 py-2 w-28">Qty Keluar</th>
                <th class="text-left font-medium px-3 py-2">Keterangan Item</th>
                <th class="px-3 py-2 w-10"></th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="(item, idx) in draftItems"
                :key="`${item.item_type}:${item.reference_id}`"
                class="border-b border-border last:border-0"
              >
                <td class="px-3 py-2">
                  <p class="font-medium">{{ item.item_name }}</p>
                  <p class="text-[11px] text-muted-foreground">Satuan: {{ item.unit }}</p>
                </td>
                <td class="px-3 py-2">
                  <Badge variant="outline" class="text-[11px]">
                    {{ item.item_type === 'retail' ? 'Retail' : 'Obat' }}
                  </Badge>
                </td>
                <td class="px-3 py-2 text-right font-mono text-xs text-muted-foreground">
                  {{ item.current_stock }} {{ item.unit }}
                </td>
                <td class="px-3 py-2">
                  <Input
                    v-model.number="item.qty"
                    type="number"
                    :step="item.item_type === 'medicine' ? '0.01' : '1'"
                    :min="item.item_type === 'medicine' ? '0.01' : '1'"
                    :max="item.current_stock"
                    class="h-8 text-right font-mono"
                    :disabled="saving"
                  />
                </td>
                <td class="px-3 py-2">
                  <Input
                    v-model="item.item_note"
                    placeholder="cth: kemasan sobek / exp 12-2026"
                    class="h-8 text-xs"
                    :disabled="saving"
                  />
                </td>
                <td class="px-3 py-2 text-right">
                  <button
                    type="button"
                    class="text-muted-foreground hover:text-destructive"
                    :disabled="saving"
                    @click="removeDraftItem(idx)"
                  >
                    <Trash2 class="h-4 w-4" />
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div
          v-else
          class="rounded-md border border-dashed border-border p-6 text-center text-xs text-muted-foreground"
        >
          Belum ada item dipilih. Cari produk retail atau obat klinik di atas untuk mencatat barang rusak/expired.
        </div>

        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-border">
          <p class="text-xs text-muted-foreground">
            Total item dicatat: <strong class="text-foreground">{{ draftItems.length }}</strong>
            &bull; Stok akan divalidasi atomik agar tidak menjadi minus.
          </p>
          <Button
            variant="destructive"
            :disabled="saving || draftItems.length === 0"
            class="gap-2"
            @click="submitWaste"
          >
            <PackageMinus class="h-4 w-4" />
            <span>{{ saving ? 'Menyimpan...' : 'Simpan & Kurangi Stok' }}</span>
          </Button>
        </div>
      </CardContent>
    </Card>

    <!-- Riwayat Stok Terbuang -->
    <Card>
      <CardHeader class="pb-3 border-b border-border">
        <CardTitle class="text-base">
          Riwayat Stok Terbuang
          <span class="text-xs font-normal text-muted-foreground">— {{ activeBranch.name }}</span>
        </CardTitle>
      </CardHeader>
      <CardContent class="p-0 overflow-x-auto">
        <div v-if="loading && entries.length === 0" class="p-6 text-sm text-muted-foreground">
          Memuat riwayat stok terbuang...
        </div>
        <div v-else-if="entries.length === 0" class="p-8 text-center text-sm text-muted-foreground">
          Belum ada catatan stok terbuang di {{ activeBranch.name }}.
        </div>
        <div v-else class="divide-y divide-border">
          <div v-for="entry in entries" :key="entry.id">
            <button
              type="button"
              class="w-full px-4 py-3 text-left flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-muted/40 transition-colors"
              @click="toggleExpand(entry.id)"
            >
              <div class="flex items-start gap-2.5 min-w-0">
                <ChevronDown v-if="expandedId === entry.id" class="h-4 w-4 mt-0.5 shrink-0 text-muted-foreground" />
                <ChevronRight v-else class="h-4 w-4 mt-0.5 shrink-0 text-muted-foreground" />
                <div class="min-w-0">
                  <p class="text-sm font-semibold">
                    {{ WASTE_REASON_LABELS[entry.reason] || entry.reason }}
                  </p>
                  <p class="text-xs text-muted-foreground">
                    {{ formatDate(entry.waste_date) }} &bull; Dicatat oleh {{ entry.created_by }}
                    <span v-if="entry.notes"> &bull; {{ entry.notes }}</span>
                  </p>
                </div>
              </div>
              <Badge variant="outline" class="w-fit ml-6 sm:ml-0 text-[11px] text-destructive border-destructive/30">
                Stok Keluar
              </Badge>
            </button>

            <div v-if="expandedId === entry.id" class="bg-muted/20 border-t border-border px-4 py-3">
              <p v-if="loadingItemsId === entry.id" class="text-xs text-muted-foreground">
                Memuat rincian item...
              </p>
              <table v-else class="w-full text-xs">
                <thead class="text-muted-foreground border-b border-border">
                  <tr>
                    <th class="text-left py-1.5 font-medium">Barang</th>
                    <th class="text-left py-1.5 font-medium">Jenis</th>
                    <th class="text-right py-1.5 font-medium">Qty Keluar</th>
                    <th class="text-left py-1.5 font-medium">Keterangan</th>
                  </tr>
                </thead>
                <tbody>
                  <tr
                    v-for="row in itemsCache[entry.id] ?? []"
                    :key="row.id"
                    class="border-b border-border/60 last:border-0"
                  >
                    <td class="py-1.5 font-medium">{{ row.item_name }}</td>
                    <td class="py-1.5 capitalize">{{ row.item_type === 'retail' ? 'Retail' : 'Obat' }}</td>
                    <td class="py-1.5 text-right font-mono text-destructive">-{{ row.qty }} {{ row.unit }}</td>
                    <td class="py-1.5 text-muted-foreground">{{ row.item_note || '-' }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  </div>
</template>
