import { computed, onMounted, ref, watch } from 'vue'
import { supabase } from '@/lib/supabase'
import { invalidateCache } from '@/lib/globalCache'
import { useActiveBranch } from '@/composables/useActiveBranch'
import { useAuth } from '@/composables/useAuth'
import type { ClinicMedicine, RetailProduct } from '@/types/database'
import type {
  InventoryCatalogOption,
  PurchaseDraftItem,
  PurchaseInvoiceItemRow,
  PurchaseInvoiceRow,
} from '@/types/inventory'

const toTodayLocal = () => {
  const d = new Date()
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

const mapInventoryError = (err: unknown, fallback: string) => {
  const msg = String((err as { message?: string })?.message || '')
  if (
    msg.includes('purchase_invoices') ||
    msg.includes('record_purchase_invoice')
  ) {
    return `${msg} (Pastikan SQL migrasi 20261223052500_add_purchase_and_waste.sql sudah dijalankan di Supabase.)`
  }
  return msg || fallback
}

export function usePurchaseInvoices() {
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
  const invoices = ref<PurchaseInvoiceRow[]>([])
  const itemsCache = ref<Record<string, PurchaseInvoiceItemRow[]>>({})
  const loadingItemsId = ref<string | null>(null)
  const expandedId = ref<string | null>(null)

  const supplierName = ref('')
  const invoiceNumber = ref('')
  const purchaseDate = ref(toTodayLocal())
  const notes = ref('')
  const draftItems = ref<PurchaseDraftItem[]>([])

  let fetchSeq = 0
  let successTimer: ReturnType<typeof setTimeout> | null = null

  const showSuccess = (msg: string) => {
    successMsg.value = msg
    if (successTimer) clearTimeout(successTimer)
    successTimer = setTimeout(() => {
      successMsg.value = ''
    }, 4500)
  }

  const draftTotal = computed(() =>
    draftItems.value.reduce((sum, it) => sum + Number(it.qty || 0) * Number(it.unit_cost || 0), 0)
  )

  const resetForm = () => {
    supplierName.value = ''
    invoiceNumber.value = ''
    purchaseDate.value = toTodayLocal()
    notes.value = ''
    draftItems.value = []
  }

  const fetchAll = async () => {
    const seq = ++fetchSeq
    const branch = activeBranchId.value
    loading.value = true
    errorMsg.value = ''
    try {
      const [retailRes, medRes, invRes] = await Promise.all([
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
          .from('purchase_invoices')
          .select('*')
          .eq('branch_id', branch)
          .order('purchase_date', { ascending: false })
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

      if (invRes.error) {
        invoices.value = []
        errorMsg.value = mapInventoryError(invRes.error, 'Gagal memuat riwayat faktur pembelian.')
      } else {
        invoices.value = (invRes.data ?? []) as PurchaseInvoiceRow[]
      }
    } catch (err) {
      if (seq !== fetchSeq) return
      errorMsg.value = mapInventoryError(err, 'Gagal memuat data faktur pembelian.')
    } finally {
      if (seq === fetchSeq) loading.value = false
    }
  }

  const loadInvoiceItems = async (invoiceId: string) => {
    if (itemsCache.value[invoiceId]) return itemsCache.value[invoiceId]
    const branch = activeBranchId.value
    loadingItemsId.value = invoiceId
    try {
      const { data, error } = await supabase
        .from('purchase_invoice_items')
        .select('*')
        .eq('purchase_invoice_id', invoiceId)
        .eq('branch_id', branch)
        .order('item_name')
      if (error) throw error
      if (branch !== activeBranchId.value) return []
      const rows = (data ?? []) as PurchaseInvoiceItemRow[]
      itemsCache.value[invoiceId] = rows
      return rows
    } catch (err) {
      errorMsg.value = mapInventoryError(err, 'Gagal memuat detail item faktur.')
      return []
    } finally {
      if (loadingItemsId.value === invoiceId) loadingItemsId.value = null
    }
  }

  const toggleExpand = async (invoiceId: string) => {
    if (expandedId.value === invoiceId) {
      expandedId.value = null
      return
    }
    expandedId.value = invoiceId
    await loadInvoiceItems(invoiceId)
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
      unit_cost: opt.default_cost,
    })
  }

  const removeDraftItem = (idx: number) => {
    draftItems.value.splice(idx, 1)
  }

  const submitInvoice = async () => {
    errorMsg.value = ''
    successMsg.value = ''

    const supplier = supplierName.value.trim()
    if (!supplier) {
      errorMsg.value = 'Nama supplier wajib diisi.'
      return false
    }
    if (draftItems.value.length === 0) {
      errorMsg.value = 'Tambahkan minimal 1 barang ke faktur pembelian.'
      return false
    }

    for (const item of draftItems.value) {
      const qty = Number(item.qty)
      const cost = Number(item.unit_cost)
      if (!Number.isFinite(qty) || qty <= 0) {
        errorMsg.value = `Jumlah "${item.item_name}" harus lebih dari 0.`
        return false
      }
      if (item.item_type === 'retail' && !Number.isInteger(qty)) {
        errorMsg.value = `Jumlah produk retail "${item.item_name}" harus bilangan bulat.`
        return false
      }
      if (!Number.isFinite(cost) || cost < 0) {
        errorMsg.value = `Harga beli "${item.item_name}" tidak boleh negatif.`
        return false
      }
    }

    const branch = activeBranchId.value
    saving.value = true
    try {
      const { data, error } = await supabase.rpc('record_purchase_invoice', {
        p_branch_id: branch,
        p_supplier_name: supplier,
        p_invoice_number: invoiceNumber.value.trim() || null,
        p_purchase_date: purchaseDate.value || toTodayLocal(),
        p_notes: notes.value.trim() || null,
        p_created_by: defaultOperator.value,
        p_items: draftItems.value.map((it) => ({
          item_type: it.item_type,
          reference_id: it.reference_id,
          qty: Number(it.qty),
          unit_cost: Number(it.unit_cost || 0),
        })),
      })
      if (error) throw error
      invalidateCache(`products:${branch}:catalog`)
      if (branch !== activeBranchId.value) return true

      const res = data as { supplier_name: string; item_count: number }
      showSuccess(
        `Faktur pembelian dari ${res?.supplier_name || supplier} tersimpan (${res?.item_count || draftItems.value.length} item). Stok otomatis bertambah.`
      )
      resetForm()
      itemsCache.value = {}
      expandedId.value = null
      await fetchAll()
      return true
    } catch (err) {
      errorMsg.value = mapInventoryError(err, 'Gagal menyimpan faktur pembelian.')
      return false
    } finally {
      saving.value = false
    }
  }

  watch(activeBranchId, () => {
    expandedId.value = null
    itemsCache.value = {}
    catalog.value = []
    invoices.value = []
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
    invoices,
    itemsCache,
    loadingItemsId,
    expandedId,
    supplierName,
    invoiceNumber,
    purchaseDate,
    notes,
    draftItems,
    draftTotal,
    fetchAll,
    toggleExpand,
    addDraftItem,
    removeDraftItem,
    submitInvoice,
    resetForm,
  }
}
