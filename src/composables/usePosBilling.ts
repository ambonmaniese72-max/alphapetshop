import { normalizeBarcode, isBarcodeMatch } from '@/utils/barcode'
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import { useRoute } from 'vue-router'
import { supabase } from '@/lib/supabase'
import { invalidateCache } from '@/lib/globalCache'
import { useActiveBranch } from '@/composables/useActiveBranch'
import { usePosCommission } from '@/composables/usePosCommission'
import type { RetailProduct, ClinicMedicine, ServiceItem } from '@/types/database'
import type { CompletedInvoice } from '@/components/billing/ReceiptModal.vue'
import type { CashierShift } from '@/components/billing/CashierShiftModal.vue'
import type {
  StaffOption,
  OwnerRow,
  PetOption,
  PendingInvoice,
  PosCartItem,
  QuickOwnerPayload,
} from '@/types/pos'

export function usePosBilling() {
  const route = useRoute()
  const { activeBranchId, activeBranch } = useActiveBranch()

  const loading = ref(false)
  const saving = ref(false)
  const savingOwner = ref(false)
  const errorMsg = ref<string | null>(null)
  const successMsg = ref<string | null>(null)
  const scanStatusMsg = ref<string | null>(null)
  const scanStatusType = ref<'success' | 'warning' | 'error' | null>(null)

  let successTimer: ReturnType<typeof setTimeout> | null = null
  let fetchSeq = 0
  let handledQueryInvoice = false

  const retailProducts = ref<RetailProduct[]>([])
  const clinicMedicines = ref<ClinicMedicine[]>([])
  const services = ref<ServiceItem[]>([])
  const unpaidInvoices = ref<PendingInvoice[]>([])
  const employees = ref<StaffOption[]>([])
  const owners = ref<OwnerRow[]>([])
  const pets = ref<PetOption[]>([])
  const activeShift = ref<CashierShift | null>(null)

  // Cart & checkout state
  const activeDraftId = ref<string | null>(null)
  const activeDraftBranchId = ref<string | null>(null)
  const activeDraftVisitId = ref<string | null>(null)
  const activeDraftStatus = ref<'draft' | 'unpaid' | 'partial' | null>(null)
  const activeDraftPaidAmount = ref<number>(0)
  const selectedOwnerId = ref<string | null>(null)
  const customerName = ref('')
  const customerPhone = ref('')
  const cart = ref<PosCartItem[]>([])
  const discountType = ref<'amount' | 'percent'>('amount')
  const discountValue = ref<number>(0)
  const paymentMode = ref<'full' | 'deposit'>('full')
  const depositAmount = ref<number>(0)
  const depositNotes = ref<string>('')
  const paymentMethod = ref<'cash' | 'qris' | 'transfer' | 'card'>('cash')
  const amountReceived = ref<number>(0)
  const completedInvoice = ref<CompletedInvoice | null>(null)

  const formatIDR = (val: number) =>
    new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(val || 0)

  const showSuccess = (msg: string) => {
    successMsg.value = msg
    if (successTimer) clearTimeout(successTimer)
    successTimer = setTimeout(() => {
      successMsg.value = null
    }, 4000)
  }

  const selectedOwner = computed(() =>
    selectedOwnerId.value ? owners.value.find((o) => o.id === selectedOwnerId.value) ?? null : null
  )

  const getOwnerPets = (ownerId: string) => pets.value.filter((p) => p.owner_id === ownerId)

  const {
    activeStaff,
    totalCommission,
    unassignedAutoCommissionCount,
    recalcCommission,
    setItemStaff,
    setItemCommissionRate,
    setItemCommissionAmount,
    enableItemCommission,
    disableItemCommission,
    prepareNewCartItem,
    prepareLoadedCartItem,
    buildCommissionPayload,
  } = usePosCommission(employees, cart)

  const resetCart = () => {
    activeDraftId.value = null
    activeDraftBranchId.value = null
    activeDraftVisitId.value = null
    activeDraftStatus.value = null
    activeDraftPaidAmount.value = 0
    cart.value = []
    selectedOwnerId.value = null
    customerName.value = ''
    customerPhone.value = ''
    discountValue.value = 0
    paymentMode.value = 'full'
    depositAmount.value = 0
    depositNotes.value = ''
    amountReceived.value = 0
  }

  const loadDraftInvoice = async (inv: PendingInvoice) => {
    const branch = inv.branch_id || activeBranchId.value
    if (branch !== activeBranchId.value) {
      errorMsg.value = 'Tagihan ini bukan milik outlet aktif.'
      return
    }
    errorMsg.value = null
    try {
      const { data: items, error } = await supabase
        .from('invoice_items')
        .select('*')
        .eq('invoice_id', inv.id)
        .eq('branch_id', branch)
      if (error) throw error
      if (branch !== activeBranchId.value) return

      activeDraftId.value = inv.id
      activeDraftBranchId.value = branch
      activeDraftVisitId.value = inv.visit_id ?? null
      activeDraftStatus.value = inv.status
      activeDraftPaidAmount.value = Math.max(0, Number(inv.paid_amount ?? 0))
      selectedOwnerId.value = inv.owner_id ?? null
      const matchedOwner = inv.owner_id ? owners.value.find((o) => o.id === inv.owner_id) ?? null : null
      customerName.value = inv.customer_name || matchedOwner?.name || ''
      customerPhone.value = matchedOwner?.phone_wa || ''
      discountValue.value = 0
      paymentMode.value = 'full'
      depositAmount.value = 0
      depositNotes.value = ''
      amountReceived.value = 0
      cart.value = (items ?? []).map((it: any) => {
        const matchedSvc = it.item_type === 'service'
          ? services.value.find((s) => s.id === it.reference_id)
          : undefined
        return prepareLoadedCartItem(it, matchedSvc?.category ?? null)
      })
    } catch (err: any) {
      if (branch === activeBranchId.value) {
        errorMsg.value = err.message || 'Gagal memuat tagihan'
      }
    }
  }

  const fetchAll = async () => {
    const branch = activeBranchId.value
    const reqSeq = ++fetchSeq
    loading.value = true
    const errs: string[] = []
    try {
      const [rRes, mRes, sRes, invRes, empRes, shiftRes, ownerRes, petRes] = await Promise.all([
        supabase.from('retail_products').select('*').eq('branch_id', branch).eq('is_active', true).order('name'),
        supabase.from('clinic_medicines').select('*').eq('branch_id', branch).order('name'),
        supabase.from('services').select('*').eq('branch_id', branch).eq('is_active', true).order('name'),
        supabase
          .from('invoices')
          .select('*')
          .eq('branch_id', branch)
          .in('status', ['draft', 'unpaid', 'partial'])
          .order('created_at', { ascending: false }),
        supabase.from('employees').select('id, branch_id, name, role').eq('branch_id', branch).eq('is_active', true).order('name'),
        supabase
          .from('cashier_shifts')
          .select('*')
          .eq('branch_id', branch)
          .eq('status', 'open')
          .order('opened_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
        supabase.from('owners').select('*').eq('branch_id', branch).order('name'),
        supabase.from('pets').select('id, branch_id, owner_id, name, species').eq('branch_id', branch).order('name'),
      ])

      if (reqSeq !== fetchSeq || branch !== activeBranchId.value) return

      if (rRes.error) errs.push(`Produk retail: ${rRes.error.message}`)
      else retailProducts.value = (rRes.data ?? []) as RetailProduct[]

      if (mRes.error) errs.push(`Obat klinik: ${mRes.error.message}`)
      else clinicMedicines.value = (mRes.data ?? []) as ClinicMedicine[]

      if (sRes.error) errs.push(`Jasa: ${sRes.error.message}`)
      else services.value = (sRes.data ?? []) as ServiceItem[]

      if (invRes.error) errs.push(`Tagihan aktif/DP: ${invRes.error.message}`)
      else unpaidInvoices.value = (invRes.data ?? []) as PendingInvoice[]

      if (empRes.error) errs.push(`Karyawan: ${empRes.error.message}`)
      else employees.value = (empRes.data ?? []) as StaffOption[]

      if (shiftRes.error) errs.push(`Shift kasir: ${shiftRes.error.message}`)
      else activeShift.value = (shiftRes.data as CashierShift | null) ?? null

      if (ownerRes.error) errs.push(`Pelanggan: ${ownerRes.error.message}`)
      else owners.value = (ownerRes.data ?? []) as OwnerRow[]

      if (petRes.error) errs.push(`Data hewan: ${petRes.error.message}`)
      else pets.value = (petRes.data ?? []) as PetOption[]

      if (errs.length > 0) errorMsg.value = errs.join(' | ')

      const queryInvId = route.query.invoice_id as string | undefined
      if (queryInvId && !handledQueryInvoice && !activeDraftId.value) {
        handledQueryInvoice = true
        const target = unpaidInvoices.value.find((i) => i.id === queryInvId)
        if (target) await loadDraftInvoice(target)
      }
    } catch (err: any) {
      if (reqSeq === fetchSeq && branch === activeBranchId.value) {
        errorMsg.value = err.message || 'Gagal memuat katalog POS'
      }
    } finally {
      if (reqSeq === fetchSeq) loading.value = false
    }
  }

  const addToCart = (item: Omit<PosCartItem, 'qty' | 'subtotal'>, defaultQty = 1) => {
    const existing = cart.value.find((c) => c.item_type === item.item_type && c.reference_id === item.reference_id)
    if (existing) {
      existing.qty = Number((existing.qty + defaultQty).toFixed(2))
      existing.subtotal = existing.qty * existing.unit_price
      recalcCommission(existing)
    } else {
      cart.value.push(prepareNewCartItem(item, defaultQty))
    }
  }

  const removeCartItem = (index: number) => {
    cart.value.splice(index, 1)
  }

  const updateQty = (index: number, newQty: number) => {
    const item = cart.value[index]
    if (!item) return
    if (newQty <= 0) return cart.value.splice(index, 1)
    item.qty = Number(newQty.toFixed(2))
    item.subtotal = item.qty * item.unit_price
    recalcCommission(item)
  }

  const findCatalogMatchByCode = (
    rawCode: string
  ): { type: 'retail'; item: RetailProduct } | { type: 'medicine'; item: ClinicMedicine } | null => {
    const lower = normalizeBarcode(rawCode)
    if (!lower) return null

    const retailExact = retailProducts.value.find((p) => normalizeBarcode((p as any).barcode) === lower)
    if (retailExact) return { type: 'retail', item: retailExact }

    const medExact = clinicMedicines.value.find((m) => normalizeBarcode((m as any).barcode) === lower)
    if (medExact) return { type: 'medicine', item: medExact }

    const retailNorm = retailProducts.value.find((p) => isBarcodeMatch((p as any).barcode, lower))
    if (retailNorm) return { type: 'retail', item: retailNorm }

    const medNorm = clinicMedicines.value.find((m) => isBarcodeMatch((m as any).barcode, lower))
    if (medNorm) return { type: 'medicine', item: medNorm }

    const retailSku = retailProducts.value.find((p) => p.sku && normalizeBarcode(p.sku) === lower)
    if (retailSku) return { type: 'retail', item: retailSku }

    return null
  }

  const handleBarcodeDetected = (rawCode: string) => {
    const code = rawCode.trim()
    if (!code) return
    const match = findCatalogMatchByCode(code)

    if (match?.type === 'retail') {
      const retailMatch = match.item
      addToCart(
        {
          item_type: 'retail',
          reference_id: retailMatch.id,
          description: retailMatch.name,
          unit: retailMatch.unit,
          unit_price: retailMatch.selling_price,
        },
        1
      )
      const inCart = cart.value.find((c) => c.item_type === 'retail' && c.reference_id === retailMatch.id)
      const msg = `Ditambahkan: ${retailMatch.name} (Qty ${inCart?.qty ?? 1} ${retailMatch.unit})`
      scanStatusType.value = 'success'
      scanStatusMsg.value = msg
      showSuccess(msg)
      return
    }

    if (match?.type === 'medicine') {
      const medMatch = match.item
      addToCart(
        {
          item_type: 'medicine',
          reference_id: medMatch.id,
          description: medMatch.name,
          unit: medMatch.base_unit,
          unit_price: medMatch.unit_price,
        },
        1
      )
      const inCart = cart.value.find((c) => c.item_type === 'medicine' && c.reference_id === medMatch.id)
      const msg = `Ditambahkan: ${medMatch.name} (Qty ${inCart?.qty ?? 1} ${medMatch.base_unit})`
      scanStatusType.value = 'success'
      scanStatusMsg.value = msg
      showSuccess(msg)
      return
    }

    const errTxt = `Barcode "${code}" belum terdaftar di katalog ${activeBranch.value.name}.`
    scanStatusType.value = 'error'
    scanStatusMsg.value = errTxt
    errorMsg.value = errTxt
  }

  const handlePosSearchEnter = (rawQuery: string): boolean => {
    if (!findCatalogMatchByCode(rawQuery)) return false
    handleBarcodeDetected(rawQuery)
    return true
  }

  const selectOwner = (owner: OwnerRow) => {
    selectedOwnerId.value = owner.id
    customerName.value = owner.name
    customerPhone.value = owner.phone_wa || ''
  }

  const clearSelectedOwner = () => {
    if (activeDraftPaidAmount.value > 0) {
      errorMsg.value = 'Pelanggan pada invoice DP aktif tidak dapat dilepas.'
      return
    }
    selectedOwnerId.value = null
    customerName.value = ''
    customerPhone.value = ''
  }

  const saveQuickOwner = async (payload: QuickOwnerPayload): Promise<boolean> => {
    const name = payload.name.trim()
    if (!name) {
      errorMsg.value = 'Nama pelanggan wajib diisi.'
      return false
    }

    const branch = activeBranchId.value
    savingOwner.value = true
    errorMsg.value = null
    try {
      const { data: newOwner, error: ownerErr } = await supabase
        .from('owners')
        .insert({
          branch_id: branch,
          name,
          phone_wa: payload.phone_wa.trim() || null,
          customer_group: payload.customer_group.trim() || null,
          address: payload.address.trim() || null,
          notes: payload.notes.trim() || null,
        })
        .select('*')
        .single()

      if (ownerErr) throw ownerErr
      const createdOwner = newOwner as OwnerRow

      let petWarn = ''
      let createdPet: PetOption | null = null
      if (payload.addPet && payload.petName.trim()) {
        const { data: newPet, error: petErr } = await supabase
          .from('pets')
          .insert({
            branch_id: branch,
            owner_id: createdOwner.id,
            name: payload.petName.trim(),
            species: payload.petSpecies,
            breed: null,
            gender: payload.petGender || 'Male',
            age: null,
          })
          .select('id, branch_id, owner_id, name, species')
          .single()

        if (petErr) petWarn = `Pelanggan tersimpan, tapi gagal menambah hewan: ${petErr.message}`
        else if (newPet) createdPet = newPet as PetOption
      }

      invalidateCache(`clients:${branch}:`)
      if (branch !== activeBranchId.value) return false

      owners.value = [...owners.value, createdOwner].sort((a, b) => a.name.localeCompare(b.name, 'id'))
      if (createdPet) {
        pets.value = [...pets.value, createdPet].sort((a, b) => a.name.localeCompare(b.name, 'id'))
      }
      selectOwner(createdOwner)

      if (petWarn) errorMsg.value = petWarn
      else showSuccess(`Pelanggan "${createdOwner.name}" ditambahkan & dipilih.`)
      return true
    } catch (err: any) {
      if (branch === activeBranchId.value) {
        errorMsg.value = err.message || 'Gagal menambah pelanggan baru'
      }
      return false
    } finally {
      savingOwner.value = false
    }
  }

  const cartSubtotal = computed(() => cart.value.reduce((sum, item) => sum + item.subtotal, 0))
  const discountTotal = computed(() => {
    if (discountValue.value <= 0) return 0
    if (discountType.value === 'percent') {
      return Math.min(cartSubtotal.value, Math.round((cartSubtotal.value * discountValue.value) / 100))
    }
    return Math.min(cartSubtotal.value, discountValue.value)
  })
  const cartTotal = computed(() => Math.max(0, cartSubtotal.value - discountTotal.value))
  const isOverpaid = computed(() => activeDraftPaidAmount.value > cartTotal.value)
  const remainingDue = computed(() => Math.max(0, cartTotal.value - activeDraftPaidAmount.value))

  const effectivePaymentAmount = computed(() => {
    if (paymentMode.value === 'deposit') return Math.max(0, Number(depositAmount.value || 0))
    return remainingDue.value
  })

  const projectedRemainingBalance = computed(() =>
    Math.max(0, remainingDue.value - effectivePaymentAmount.value)
  )

  const cashChange = computed(() =>
    paymentMethod.value === 'cash' ? Math.max(0, amountReceived.value - effectivePaymentAmount.value) : 0
  )

  const primaryActionLabel = computed(() => {
    if (saving.value) return 'Memproses...'
    if (paymentMode.value === 'deposit') return activeDraftPaidAmount.value > 0 ? 'Simpan DP Tambahan' : 'Simpan DP'
    if (activeDraftPaidAmount.value > 0) return remainingDue.value === 0 ? 'Selesaikan Tagihan' : 'Lunasi Sisa'
    return 'Bayar Lunas'
  })

  const setDepositPreset = (preset: '25' | '50' | '50000' | '100000') => {
    const base = remainingDue.value
    if (base <= 1) return
    if (preset === '25') depositAmount.value = Math.min(base - 1, Math.round(base * 0.25))
    else if (preset === '50') depositAmount.value = Math.min(base - 1, Math.round(base * 0.5))
    else depositAmount.value = Math.min(base - 1, Number(preset))
  }

  const saveInvoice = async (action: 'draft' | 'pay') => {
    if (cart.value.length === 0) return

    const currentDraftId = activeDraftId.value
    const branch = activeDraftBranchId.value || activeBranchId.value
    if (currentDraftId && activeDraftBranchId.value && activeDraftBranchId.value !== activeBranchId.value) {
      errorMsg.value = 'Outlet aktif berubah. Muat ulang tagihan terlebih dahulu.'
      return
    }

    const cashierName = activeShift.value?.opened_by || 'cashier'
    const resolvedName = customerName.value.trim() || selectedOwner.value?.name || 'Walk-in Customer'
    const prevPaid = activeDraftPaidAmount.value
    const cartSnapshot = [...cart.value]
    const subtotalSnapshot = cartSubtotal.value
    const discountSnapshot = discountTotal.value
    const totalSnapshot = cartTotal.value
    const phoneSnapshot = customerPhone.value.trim() || undefined
    const methodSnapshot = paymentMethod.value
    const itemsPayload = cart.value.map((item) => ({
      item_type: item.item_type,
      reference_id: item.reference_id,
      description: item.description,
      qty: item.qty,
      unit_price: item.unit_price,
      subtotal: item.subtotal,
      ...buildCommissionPayload(item),
    }))

    if (action === 'draft') {
      if (activeDraftStatus.value === 'partial') {
        errorMsg.value = 'Invoice ini sudah memiliki DP aktif. Gunakan tombol Bayar / Simpan DP untuk memperbarui.'
        return
      }
      saving.value = true
      errorMsg.value = null
      try {
        const { error: rpcError } = await supabase.rpc('process_pos_checkout', {
          p_branch_id: branch,
          p_customer_name: resolvedName,
          p_owner_id: selectedOwnerId.value || null,
          p_visit_id: activeDraftVisitId.value || null,
          p_status: 'draft',
          p_payment_method: null,
          p_total_amount: totalSnapshot,
          p_items: itemsPayload,
          p_created_by: cashierName,
        })
        if (rpcError) throw rpcError

        let draftCleanupWarning = ''
        if (currentDraftId) {
          const { error: delItemsErr } = await supabase
            .from('invoice_items')
            .delete()
            .eq('invoice_id', currentDraftId)
            .eq('branch_id', branch)
          const { error: delInvErr } = await supabase
            .from('invoices')
            .delete()
            .eq('id', currentDraftId)
            .eq('branch_id', branch)
          if (delItemsErr || delInvErr) {
            draftCleanupWarning = `Draft baru tersimpan, tapi gagal menghapus draft lama: ${delItemsErr?.message || delInvErr?.message}`
          }
        }
        if (branch === activeBranchId.value) {
          resetCart()
          await fetchAll()
          if (draftCleanupWarning) errorMsg.value = draftCleanupWarning
          else showSuccess(`Draft tagihan "${resolvedName}" berhasil disimpan.`)
        }
      } catch (err: any) {
        errorMsg.value = err.message || 'Gagal menyimpan draft tagihan'
      } finally {
        saving.value = false
      }
      return
    }

    if (isOverpaid.value) {
      errorMsg.value = `Total tagihan (${formatIDR(totalSnapshot)}) tidak boleh lebih kecil dari DP yang sudah dibayar (${formatIDR(prevPaid)}).`
      return
    }

    const payAmt = effectivePaymentAmount.value
    if (paymentMode.value === 'deposit') {
      if (!selectedOwnerId.value && !customerName.value.trim()) {
        errorMsg.value = 'Untuk transaksi DP, pilih atau isi nama pelanggan terlebih dahulu.'
        return
      }
      if (payAmt <= 0) {
        errorMsg.value = 'Nominal DP harus lebih dari 0.'
        return
      }
      if (payAmt >= remainingDue.value) {
        errorMsg.value = 'Nominal DP harus lebih kecil dari sisa tagihan. Pilih mode Lunas untuk bayar penuh.'
        return
      }
    }

    if (payAmt > 0 && methodSnapshot === 'cash' && amountReceived.value < payAmt) {
      errorMsg.value = 'Uang diterima kurang dari nominal yang harus dibayar.'
      return
    }

    saving.value = true
    errorMsg.value = null
    try {
      const now = new Date().toISOString()
      const notesClean = depositNotes.value.trim() || null
      const receivedVal = methodSnapshot === 'cash' ? amountReceived.value : payAmt
      const changeVal = methodSnapshot === 'cash' ? cashChange.value : 0
      const remSnapshot = projectedRemainingBalance.value
      let targetInvoiceId: string | null = null

      if (currentDraftId) {
        const { data: updatedId, error: rpcError } = await supabase.rpc('record_invoice_payment', {
          p_branch_id: branch,
          p_invoice_id: currentDraftId,
          p_customer_name: resolvedName,
          p_owner_id: selectedOwnerId.value || null,
          p_payment_method: methodSnapshot,
          p_total_amount: totalSnapshot,
          p_payment_amount: payAmt,
          p_received_amount: receivedVal,
          p_change_amount: changeVal,
          p_items: itemsPayload,
          p_notes: notesClean,
          p_created_by: cashierName,
        })
        if (rpcError) throw rpcError
        targetInvoiceId = String(updatedId || currentDraftId)
      } else if (paymentMode.value === 'deposit') {
        const { data: newDepositId, error: rpcError } = await supabase.rpc('process_pos_deposit', {
          p_branch_id: branch,
          p_customer_name: resolvedName,
          p_owner_id: selectedOwnerId.value || null,
          p_visit_id: null,
          p_payment_method: methodSnapshot,
          p_total_amount: totalSnapshot,
          p_deposit_amount: payAmt,
          p_received_amount: receivedVal,
          p_change_amount: changeVal,
          p_items: itemsPayload,
          p_notes: notesClean,
          p_created_by: cashierName,
        })
        if (rpcError) throw rpcError
        targetInvoiceId = String(newDepositId)
      } else {
        const { data: newInvoiceId, error: rpcError } = await supabase.rpc('process_pos_checkout', {
          p_branch_id: branch,
          p_customer_name: resolvedName,
          p_owner_id: selectedOwnerId.value || null,
          p_visit_id: null,
          p_status: 'paid',
          p_payment_method: methodSnapshot,
          p_total_amount: totalSnapshot,
          p_items: itemsPayload,
          p_created_by: cashierName,
        })
        if (rpcError) throw rpcError
        targetInvoiceId = String(newInvoiceId)
      }

      if (targetInvoiceId) {
        invalidateCache(`finance:${branch}:`)
        invalidateCache(`products:${branch}:catalog`)
        const mode: 'full' | 'deposit' | 'settlement' =
          remSnapshot > 0 ? 'deposit' : prevPaid > 0 ? 'settlement' : 'full'

        completedInvoice.value = {
          branch_id: branch,
          id: targetInvoiceId,
          customer_name: resolvedName,
          customer_phone: phoneSnapshot,
          items: cartSnapshot,
          subtotal: subtotalSnapshot,
          discount_total: discountSnapshot,
          total: totalSnapshot,
          payment_method: methodSnapshot,
          received: receivedVal,
          change: changeVal,
          paid_at: now,
          payment_mode: mode,
          paid_before: prevPaid,
          payment_amount: payAmt,
          total_paid: prevPaid + payAmt,
          remaining_balance: remSnapshot,
          cashier_name: cashierName,
          notes: notesClean || undefined,
        }
      }

      if (branch === activeBranchId.value) {
        resetCart()
        await fetchAll()
      }
    } catch (err: any) {
      errorMsg.value = err.message || 'Gagal memproses pembayaran'
    } finally {
      saving.value = false
    }
  }

  watch(activeBranchId, () => {
    resetCart()
    completedInvoice.value = null
    activeShift.value = null
    retailProducts.value = []
    clinicMedicines.value = []
    services.value = []
    unpaidInvoices.value = []
    employees.value = []
    owners.value = []
    pets.value = []
    errorMsg.value = null
    scanStatusMsg.value = null
    scanStatusType.value = null
    fetchAll()
  })

  onMounted(fetchAll)
  onBeforeUnmount(() => {
    if (successTimer) clearTimeout(successTimer)
  })

  return {
    activeBranchId,
    activeBranch,
    loading,
    saving,
    savingOwner,
    errorMsg,
    successMsg,
    scanStatusMsg,
    scanStatusType,
    retailProducts,
    clinicMedicines,
    services,
    unpaidInvoices,
    owners,
    pets,
    activeShift,
    activeDraftId,
    activeDraftStatus,
    activeDraftPaidAmount,
    selectedOwnerId,
    selectedOwner,
    customerName,
    customerPhone,
    cart,
    activeStaff,
    totalCommission,
    unassignedAutoCommissionCount,
    discountType,
    discountValue,
    discountTotal,
    cartTotal,
    isOverpaid,
    remainingDue,
    paymentMode,
    depositAmount,
    depositNotes,
    effectivePaymentAmount,
    projectedRemainingBalance,
    paymentMethod,
    amountReceived,
    cashChange,
    primaryActionLabel,
    completedInvoice,
    formatIDR,
    getOwnerPets,
    addToCart,
    removeCartItem,
    updateQty,
    recalcCommission,
    setItemStaff,
    setItemCommissionRate,
    setItemCommissionAmount,
    enableItemCommission,
    disableItemCommission,
    handleBarcodeDetected,
    handlePosSearchEnter,
    selectOwner,
    clearSelectedOwner,
    saveQuickOwner,
    resetCart,
    loadDraftInvoice,
    setDepositPreset,
    saveInvoice,
  }
}
