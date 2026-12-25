import { computed, onMounted, ref, watch } from 'vue'
import { supabase } from '@/lib/supabase'
import { invalidateCache } from '@/lib/globalCache'
import { useActiveBranch } from '@/composables/useActiveBranch'
import { useAuth } from '@/composables/useAuth'
import type { ClinicMedicine, RetailProduct } from '@/types/database'
import type {
  InventoryCatalogOption,
  StockWasteDraftItem,
  StockWasteEntryRow,
  StockWasteItemRow,
  WasteReason,
} from '@/types/inventory'

const toTodayLocal = () => {
  const d = new Date()
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

const mapWasteError = (err: unknown, fallback: string) => {
  const msg = String((err as { message?: string })?.message || '')
  if (
    msg.includes('stock_waste_entries') ||
    msg.includes('record_stock_waste')
  ) {
    return `${msg} (Pastikan SQL migrasi 20261223052500_add_purchase_and_waste.sql sudah dijalankan di Supabase.)`
  }
  return msg || fallback
}

export function useStockWaste() {
  const { activeBranchId, activeBranch } = useActiveBranch()
  const { profile, user } = useAuth()

  const defaultOperator = computed(
    () => profile.value?.name?.trim() || profile.value?.email || user.value?.email || 'staff'
  )

  const loading = ref(false)
  const saving = ref(false)
  const errorMsg = ref('')
  const successMsg = ref('')

  const catalog = ref<InventoryCatalogOption[]>([])
  const entries = ref<StockWasteEntryRow[]>([])
  const itemsCache = ref<Record<string, StockWasteItemRow[]>>({})
  const loadingItemsId = ref<string | null>(null)
  const expandedId = ref<string | null>(null)

  const wasteDate = ref(toTodayLocal())
  const reason = ref<WasteReason>('expired')
  const notes = ref('')
  const draftItems = ref<StockWasteDraftItem[]>([])

  let fetchSeq = 0
  let successTimer: ReturnType<typeof setTimeout> | null = null

  const showSuccess = (msg: string) => {
    successMsg.value = msg
    if (successTimer) clearTimeout(successTimer)
    successTimer = setTimeout(() => {
      successMsg.value = ''
    }, 4500)
  }

  const resetForm = () => {
    wasteDate.value = toTodayLocal()
    reason.value = 'expired'
    notes.value = ''
    draftItems.value = []
  }

  const fetchAll = async () => {
    const seq = ++fetchSeq
    const branch = activeBranchId.value
    loading.value = true
    errorMsg.value = ''
    try {
      const [retailRes, medRes, entryRes] = await Promise.all([
        supabase
          .from('retail_products')
          .select('id, name, unit, current_stock, cost_price, sku, barcode, is_active')
          .eq('branch_id', branch)
          .eq('is_active', true)
          .order('name'),
        supabase
          .from('clinic_medicines')
          .select('id, name, base_unit, current_stock, unit_price, barcode')
          .eq('branch_id', branch)
          .order('name'),
        supabase
          .from('stock_waste_entries')
          .select('*')
          .eq('branch_id', branch)
          .order('waste_date', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(50),
      ])

      if (seq !== fetchSeq || branch !== activeBranchId.value) return
      if (retailRes.error) throw retailRes.error
      if (medRes.error) throw medRes.error

      const retailOpts: InventoryCatalogOption[] = ((retailRes.data ?? []) as RetailProduct[]).map(
        (p) => ({
          item_type: 'retail',
          reference_id: p.id,
          name: p.name,
          unit: p.unit,
          current_stock: Number(p.current_stock || 0),
          default_cost: Number(p.cost_price || 0),
          sku: p.sku ?? null,
          barcode: p.barcode ?? null,
        })
      )
      const medOpts: InventoryCatalogOption[] = ((medRes.data ?? []) as ClinicMedicine[]).map(
        (m) => ({
          item_type: 'medicine',
          reference_id: m.id,
          name: m.name,
          unit: m.base_unit,
          current_stock: Number(m.current_stock || 0),
          default_cost: Number(m.unit_price || 0),
          sku: null,
          barcode: m.barcode ?? null,
        })
      )
      catalog.value = [...retailOpts, ...medOpts]

      if (entryRes.error) {
        entries.value = []
        errorMsg.value = mapWasteError(entryRes.error, 'Gagal memuat riwayat stok terbuang.')
      } else {
        entries.value = (entryRes.data ?? []) as StockWasteEntryRow[]
      }
    } catch (err) {
      if (seq !== fetchSeq) return
      errorMsg.value = mapWasteError(err, 'Gagal memuat data stok terbuang.')
    } finally {
      if (seq === fetchSeq) loading.value = false
    }
  }

  const loadEntryItems = async (entryId: string) => {
    if (itemsCache.value[entryId]) return itemsCache.value[entryId]
    const branch = activeBranchId.value
    loadingItemsId.value = entryId
    try {
      const { data, error } = await supabase
        .from('stock_waste_items')
        .select('*')
        .eq('waste_entry_id', entryId)
        .eq('branch_id', branch)
        .order('item_name')
      if (error) throw error
      if (branch !== activeBranchId.value) return []
      const rows = (data ?? []) as StockWasteItemRow[]
      itemsCache.value[entryId] = rows
      return rows
    } catch (err) {
      errorMsg.value = mapWasteError(err, 'Gagal memuat detail item stok terbuang.')
      return []
    } finally {
      if (loadingItemsId.value === entryId) loadingItemsId.value = null
    }
  }

  const toggleExpand = async (entryId: string) => {
    if (expandedId.value === entryId) {
      expandedId.value = null
      return
    }
    expandedId.value = entryId
    await loadEntryItems(entryId)
  }

  const addDraftItem = (opt: InventoryCatalogOption) => {
    errorMsg.value = ''
    const existing = draftItems.value.find(
      (i) => i.item_type === opt.item_type && i.reference_id === opt.reference_id
    )
    if (existing) {
      existing.qty = Number((existing.qty + 1).toFixed(2))
      return
    }
    draftItems.value.push({
      item_type: opt.item_type,
      reference_id: opt.reference_id,
      item_name: opt.name,
      unit: opt.unit,
      current_stock: opt.current_stock,
      qty: 1,
      item_note: '',
    })
  }

  const removeDraftItem = (idx: number) => {
    draftItems.value.splice(idx, 1)
  }

  const submitWaste = async () => {
    errorMsg.value = ''
    successMsg.value = ''

    if (draftItems.value.length === 0) {
      errorMsg.value = 'Tambahkan minimal 1 barang yang terbuang/rusak.'
      return false
    }

    for (const item of draftItems.value) {
      const qty = Number(item.qty)
      if (!Number.isFinite(qty) || qty <= 0) {
        errorMsg.value = `Jumlah "${item.item_name}" harus lebih dari 0.`
        return false
      }
      if (item.item_type === 'retail' && !Number.isInteger(qty)) {
        errorMsg.value = `Jumlah produk retail "${item.item_name}" harus bilangan bulat.`
        return false
      }
      if (qty > item.current_stock) {
        errorMsg.value = `Jumlah "${item.item_name}" melebihi stok tersedia (${item.current_stock} ${item.unit}).`
        return false
      }
    }

    const branch = activeBranchId.value
    saving.value = true
    try {
      const { data, error } = await supabase.rpc('record_stock_waste', {
        p_branch_id: branch,
        p_reason: reason.value,
        p_waste_date: wasteDate.value || toTodayLocal(),
        p_notes: notes.value.trim() || null,
        p_created_by: defaultOperator.value,
        p_items: draftItems.value.map((it) => ({
          item_type: it.item_type,
          reference_id: it.reference_id,
          qty: Number(it.qty),
          item_note: it.item_note.trim() || null,
        })),
      })
      if (error) throw error
      invalidateCache(`products:${branch}:catalog`)
      if (branch !== activeBranchId.value) return true

      const res = data as { item_count: number }
      showSuccess(
        `Pencatatan stok terbuang tersimpan (${res?.item_count || draftItems.value.length} item). Stok otomatis berkurang.`
      )
      resetForm()
      itemsCache.value = {}
      expandedId.value = null
      await fetchAll()
      return true
    } catch (err) {
      errorMsg.value = mapWasteError(err, 'Gagal mencatat stok terbuang.')
      return false
    } finally {
      saving.value = false
    }
  }

  watch(activeBranchId, () => {
    expandedId.value = null
    itemsCache.value = {}
    catalog.value = []
    entries.value = []
    resetForm()
    void fetchAll()
  })

  onMounted(fetchAll)

  return {
    activeBranchId,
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
    resetForm,
  }
}
