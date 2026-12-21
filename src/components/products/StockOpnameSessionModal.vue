<script setup lang="ts">
import { computed, ref, toRef, watch } from 'vue'
import {
  AlertTriangle,
  CheckCircle2,
  Plus,
  RefreshCw,
  ScanBarcode,
  Search,
  X,
} from 'lucide-vue-next'
import type { ClinicMedicine, RetailProduct } from '@/types/database'
import { opnameItemKey } from '@/types/opname'
import { useStockOpnameSession } from '@/composables/useStockOpnameSession'
import BarcodeScannerModal from '@/components/common/BarcodeScannerModal.vue'
import OpnameSessionCreateForm from './OpnameSessionCreateForm.vue'
import OpnameBarcodeLinkAlert from './OpnameBarcodeLinkAlert.vue'
import OpnameSessionItemRow from './OpnameSessionItemRow.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'

const props = withDefaults(
  defineProps<{
    open: boolean
    retailProducts: RetailProduct[]
    clinicMedicines: ClinicMedicine[]
    defaultOperator?: string
  }>(),
  {
    defaultOperator: 'staff',
  }
)

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'finalized', msg: string): void
  (e: 'catalog-updated'): void
  (e: 'draft-changed'): void
  (e: 'error', msg: string): void
}>()

const searchInput = ref('')
const showScanner = ref(false)

const {
  activeBranchId,
  activeBranch,
  loading,
  creating,
  finalizing,
  savingRow,
  linkingBarcode,
  refreshingLive,
  session,
  items,
  operatorName,
  scanMode,
  itemFilter,
  conflictMode,
  scanStatusMsg,
  scanStatusType,
  unregisteredBarcode,
  catalogEntries,
  conflictItems,
  diffItems,
  missingReasonCount,
  filteredItems,
  getSearchSuggestions,
  getLiveStock,
  hasConflict,
  getProjectedTarget,
  getDiff,
  resetSessionState,
  refreshLiveStocks,
  loadDraftSession,
  createSession,
  persistSingleItem,
  registerCatalogItem,
  handleDetectedCode,
  handleSearchEnter,
  linkUnregisteredBarcode,
  loadAllScopedProducts,
  adjustQty,
  updateRowStock,
  updateRowReason,
  removeRow,
  cancelSession,
  finalizeSession,
  saveAndClose,
} = useStockOpnameSession({
  retailProducts: toRef(props, 'retailProducts'),
  clinicMedicines: toRef(props, 'clinicMedicines'),
  defaultOperator: toRef(props, 'defaultOperator'),
  onCatalogUpdated: () => emit('catalog-updated'),
  onDraftChanged: () => emit('draft-changed'),
  onFinalized: (msg) => emit('finalized', msg),
  onError: (msg) => emit('error', msg),
  onClose: () => emit('close'),
})

const searchSuggestions = computed(() => getSearchSuggestions(searchInput.value))

const onSearchEnter = async () => {
  const cleared = await handleSearchEnter(searchInput.value)
  if (cleared) searchInput.value = ''
}

watch(
  () => props.open,
  (isOpen) => {
    if (!isOpen) {
      showScanner.value = false
      return
    }
    searchInput.value = ''
    resetSessionState()
    loadDraftSession()
  },
  { immediate: true }
)

watch(activeBranchId, () => {
  showScanner.value = false
  searchInput.value = ''
  resetSessionState()
  if (props.open) loadDraftSession()
})
</script>

<template>
  <div
    v-if="open"
    class="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-2 sm:p-4"
  >
    <Card class="w-full max-w-5xl bg-background border-border max-h-[95vh] flex flex-col overflow-hidden">
      <CardHeader class="flex flex-row items-center justify-between pb-3 border-b border-border shrink-0">
        <div class="min-w-0">
          <CardTitle class="text-base flex flex-wrap items-center gap-2">
            <span>Sesi Stock Opname</span>
            <Badge v-if="session" variant="secondary" class="font-mono text-[10px]">
              {{ session.session_code }}
            </Badge>
            <Badge v-if="session" variant="outline" class="text-[10px]">DRAFT</Badge>
          </CardTitle>
          <p class="text-[11px] text-muted-foreground mt-0.5">
            Outlet: <strong class="text-foreground">{{ activeBranch.name }}</strong> &middot; Scan barang pakai kamera HP atau scanner Bluetooth.
          </p>
        </div>
        <button
          type="button"
          class="p-1 text-muted-foreground hover:text-foreground"
          @click="saveAndClose"
        >
          <X class="h-4 w-4" />
        </button>
      </CardHeader>

      <CardContent class="p-3 sm:p-4 flex-1 overflow-y-auto space-y-4">
        <div v-if="loading" class="py-12 text-center text-sm text-muted-foreground">
          Memuat sesi opname...
        </div>

        <OpnameSessionCreateForm
          v-else-if="!session"
          :branch-name="activeBranch.name"
          :default-operator="defaultOperator"
          :creating="creating"
          @cancel="emit('close')"
          @submit="createSession"
        />

        <template v-else>
          <!-- Toolbar Scan & Cari -->
          <div class="rounded-lg border border-border bg-muted/30 p-3 space-y-3">
            <div class="flex flex-col md:flex-row md:items-center gap-2">
              <Button type="button" class="gap-2 shrink-0" @click="showScanner = true">
                <ScanBarcode class="h-4 w-4" />
                <span>Scan Barcode HP</span>
              </Button>

              <div class="relative flex-1">
                <Search class="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <Input
                  v-model="searchInput"
                  placeholder="Scan alat Bluetooth atau cari nama / SKU / barcode (Enter)..."
                  class="pl-9 h-9 text-sm bg-background"
                  @keydown.enter.prevent="onSearchEnter"
                />
                <div
                  v-if="searchSuggestions.length > 0"
                  class="absolute left-0 right-0 top-10 z-20 rounded-md border border-border bg-background shadow-lg divide-y divide-border"
                >
                  <button
                    v-for="cand in searchSuggestions"
                    :key="opnameItemKey(cand.item_type, cand.id)"
                    type="button"
                    class="w-full px-3 py-2 text-left text-xs hover:bg-muted flex items-center justify-between gap-2"
                    @click="searchInput = ''; registerCatalogItem(cand, false)"
                  >
                    <div class="min-w-0">
                      <p class="font-medium truncate">{{ cand.name }}</p>
                      <p class="text-[10px] text-muted-foreground font-mono">
                        {{ cand.item_type === 'retail' ? 'Retail' : 'Obat' }}
                        <span v-if="cand.barcode"> &middot; {{ cand.barcode }}</span>
                        <span v-else-if="cand.sku"> &middot; {{ cand.sku }}</span>
                      </p>
                    </div>
                    <span class="text-[11px] text-muted-foreground shrink-0">
                      Stok: {{ cand.current_stock }} {{ cand.unit }}
                    </span>
                  </button>
                </div>
              </div>

              <Button
                type="button"
                variant="outline"
                size="sm"
                class="h-9 gap-1.5 shrink-0"
                @click="loadAllScopedProducts"
              >
                <Plus class="h-3.5 w-3.5" />
                <span>Muat Semua</span>
              </Button>
            </div>

            <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div class="inline-flex rounded-md border border-border p-0.5 bg-background w-fit">
                <button
                  type="button"
                  class="px-2.5 py-1 text-xs font-medium rounded-sm transition-colors"
                  :class="
                    scanMode === 'increment'
                      ? 'bg-primary text-primary-foreground'
                      : 'text-muted-foreground hover:text-foreground'
                  "
                  @click="scanMode = 'increment'"
                >
                  Mode Auto +1
                </button>
                <button
                  type="button"
                  class="px-2.5 py-1 text-xs font-medium rounded-sm transition-colors"
                  :class="
                    scanMode === 'manual'
                      ? 'bg-primary text-primary-foreground'
                      : 'text-muted-foreground hover:text-foreground'
                  "
                  @click="scanMode = 'manual'"
                >
                  Input Manual
                </button>
              </div>
              <p class="text-[11px] text-muted-foreground">
                {{
                  scanMode === 'increment'
                    ? 'Setiap scan barang menambah hitungan fisik +1 (mulai dari 1 saat scan pertama).'
                    : 'Scan langsung memilih barang dengan angka awal = stok sistem, lalu ubah manual.'
                }}
              </p>
            </div>
          </div>

          <OpnameBarcodeLinkAlert
            v-if="unregisteredBarcode"
            :barcode="unregisteredBarcode"
            :candidates="catalogEntries"
            :linking="linkingBarcode"
            @close="unregisteredBarcode = null"
            @link="linkUnregisteredBarcode"
          />

          <div
            v-if="conflictItems.length > 0"
            class="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 space-y-2 text-xs"
          >
            <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <p class="font-semibold text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                <AlertTriangle class="h-4 w-4 shrink-0" />
                <span>
                  {{ conflictItems.length }} barang berubah stoknya di sistem sejak mulai opname (ada penjualan/mutasi).
                </span>
              </p>
              <select
                v-model="conflictMode"
                class="h-8 rounded-md border border-input bg-background px-2 text-xs"
              >
                <option value="apply_delta">Terapkan Selisih (Disarankan)</option>
                <option value="overwrite">Timpa ke Angka Fisik</option>
                <option value="abort">Batalkan Finalisasi Jika Berubah</option>
              </select>
            </div>
          </div>

          <!-- Filter & Status Bar -->
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="inline-flex rounded-md border border-border p-0.5 bg-muted/40">
              <button
                type="button"
                class="px-2.5 py-1 text-xs font-medium rounded-sm"
                :class="itemFilter === 'all' ? 'bg-background shadow-sm text-foreground' : 'text-muted-foreground'"
                @click="itemFilter = 'all'"
              >
                Semua ({{ items.length }})
              </button>
              <button
                type="button"
                class="px-2.5 py-1 text-xs font-medium rounded-sm"
                :class="itemFilter === 'diff' ? 'bg-background shadow-sm text-foreground' : 'text-muted-foreground'"
                @click="itemFilter = 'diff'"
              >
                Selisih ({{ diffItems.length }})
              </button>
              <button
                type="button"
                class="px-2.5 py-1 text-xs font-medium rounded-sm"
                :class="itemFilter === 'match' ? 'bg-background shadow-sm text-foreground' : 'text-muted-foreground'"
                @click="itemFilter = 'match'"
              >
                Sesuai ({{ items.length - diffItems.length }})
              </button>
            </div>

            <div class="flex items-center gap-2 text-[11px] text-muted-foreground">
              <span v-if="savingRow">Menyimpan...</span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                class="h-7 px-2 text-xs gap-1"
                :disabled="refreshingLive"
                @click="refreshLiveStocks"
              >
                <RefreshCw class="h-3 w-3" :class="refreshingLive ? 'animate-spin' : ''" />
                <span>Cek Stok Live</span>
              </Button>
            </div>
          </div>

          <!-- Daftar Item -->
          <div
            v-if="filteredItems.length === 0"
            class="py-10 text-center text-sm text-muted-foreground border border-dashed border-border rounded-lg"
          >
            {{
              items.length === 0
                ? 'Belum ada barang discan. Tekan Scan Barcode HP atau cari barang di atas.'
                : 'Tidak ada item pada filter ini.'
            }}
          </div>

          <div v-else class="space-y-2">
            <OpnameSessionItemRow
              v-for="row in filteredItems"
              :key="opnameItemKey(row.item_type, row.reference_id)"
              :row="row"
              :live-stock="getLiveStock(row)"
              :has-conflict="hasConflict(row)"
              :projected-target="getProjectedTarget(row)"
              :diff="getDiff(row)"
              @adjust="(delta) => adjustQty(row, delta)"
              @update-stock="(raw) => updateRowStock(row, raw)"
              @update-reason="(val) => updateRowReason(row, val)"
              @commit="persistSingleItem(row)"
              @remove="removeRow(row)"
            />
          </div>
        </template>
      </CardContent>

      <div
        v-if="session"
        class="border-t border-border p-3 sm:p-4 bg-muted/20 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 shrink-0"
      >
        <div class="text-xs text-muted-foreground space-y-0.5">
          <p>
            <strong class="text-foreground">{{ items.length }}</strong> dihitung &middot;
            <strong class="text-foreground">{{ diffItems.length }}</strong> berselisih
            <span v-if="missingReasonCount > 0" class="text-destructive font-medium">
              ({{ missingReasonCount }} belum ada alasan)
            </span>
          </p>
          <p>Petugas: <span class="font-medium text-foreground">{{ operatorName }}</span></p>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            class="text-destructive hover:text-destructive"
            @click="cancelSession"
          >
            Batalkan Sesi
          </Button>
          <Button type="button" variant="outline" size="sm" @click="saveAndClose">
            Simpan Draft &amp; Tutup
          </Button>
          <Button
            type="button"
            size="sm"
            class="gap-1.5"
            :disabled="finalizing || items.length === 0"
            @click="finalizeSession"
          >
            <CheckCircle2 class="h-4 w-4" />
            <span>{{ finalizing ? 'Memfinalisasi...' : 'Finalisasi Opname' }}</span>
          </Button>
        </div>
      </div>
    </Card>

    <BarcodeScannerModal
      :open="showScanner"
      :continuous="true"
      title="Scan Barang Opname"
      :hint="
        scanMode === 'increment'
          ? 'Mode Auto +1: setiap scan menambah hitungan fisik +1.'
          : 'Mode Manual: scan untuk memasukkan barang ke daftar.'
      "
      :status-message="scanStatusMsg"
      :status-type="scanStatusType"
      @close="showScanner = false"
      @detected="handleDetectedCode"
    />
  </div>
</template>