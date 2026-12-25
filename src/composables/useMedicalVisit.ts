import { computed, ref, watch, type Ref } from 'vue'
import { supabase } from '@/lib/supabase'
import { invalidateCache } from '@/lib/globalCache'
import { useActiveBranch } from '@/composables/useActiveBranch'
import { useAuth } from '@/composables/useAuth'
import type { ClinicMedicine, ServiceItem } from '@/types/database'
import type {
  AddendumType,
  DifferentialItem,
  InformedConsentRow,
  LinkedInvoiceSummary,
  MedicalVisitRow,
  PeSystemsMap,
  PetProblemRow,
  PrescriptionDispenseMode,
  ProblemSeverity,
  ProblemType,
  PrognosisStatus,
  SendVisitToBillingResult,
  VisitAddendumRow,
  VisitBillableItemType,
  VisitItemRow,
  VisitPrescriptionRow,
  VisitSoapRow,
  VisitVitalsRow,
} from '@/types/medical'
import { calculateDeltaWeightPct } from '@/utils/medical'

export interface MedicalVetOption {
  id: string
  name: string
  role: string
}

const VET_ROLES = new Set(['doctor', 'dokter', 'admin', 'owner'])

export function useMedicalVisit(visitIdRef: Ref<string | null>) {
  const { activeBranchId, activeBranch } = useActiveBranch()
  const { profile } = useAuth()
  let fetchSeq = 0

  const loading = ref(false)
  const saving = ref(false)
  const sendingBilling = ref(false)
  const errorMsg = ref('')
  const successMsg = ref('')

  // Selector list saat tanpa :visitId
  const activeVisits = ref<MedicalVisitRow[]>([])

  // Data kunjungan terpilih
  const visit = ref<MedicalVisitRow | null>(null)
  const previousWeightKg = ref<number | null>(null)
  const problems = ref<PetProblemRow[]>([])
  const vitalsList = ref<VisitVitalsRow[]>([])
  const soap = ref<VisitSoapRow | null>(null)
  const addenda = ref<VisitAddendumRow[]>([])
  const items = ref<VisitItemRow[]>([])
  const prescriptions = ref<VisitPrescriptionRow[]>([])
  const consents = ref<InformedConsentRow[]>([])
  const linkedInvoice = ref<LinkedInvoiceSummary | null>(null)

  // Referensi cabang aktif
  const vets = ref<MedicalVetOption[]>([])
  const services = ref<ServiceItem[]>([])
  const medicines = ref<ClinicMedicine[]>([])

  const isReadOnlyBranch = computed(() => {
    if (!visit.value) return false
    return visit.value.branch_id !== activeBranchId.value
  })

  const isLocked = computed(() => Boolean(visit.value?.is_locked || soap.value?.is_locked))
  const canEditClinical = computed(() => Boolean(visit.value && !isReadOnlyBranch.value && !isLocked.value))
  const canWriteBranch = computed(() => Boolean(visit.value && !isReadOnlyBranch.value))

  const latestVitals = computed(() => vitalsList.value[0] ?? null)

  const currentWeightForDelta = computed(() =>
    latestVitals.value?.weight_kg ?? visit.value?.weight_kg ?? null
  )

  const computedDeltaWeightPct = computed(() =>
    calculateDeltaWeightPct(currentWeightForDelta.value, previousWeightKg.value)
  )

  const billableTotal = computed(() => {
    const itemSum = items.value
      .filter((i) => i.is_billable && !i.is_declined)
      .reduce((sum, i) => sum + Number(i.qty || 0) * Number(i.unit_price || 0), 0)
    const rxSum = prescriptions.value
      .filter((r) => r.dispense_mode !== 'external_rx' && r.is_billable && !r.is_declined && Boolean(r.medicine_id))
      .reduce((sum, r) => sum + Number(r.total_qty || 0) * Number(r.unit_price || 0), 0)
    return itemSum + rxSum
  })

  const billableCount = computed(() => {
    const iCnt = items.value.filter((i) => i.is_billable && !i.is_declined).length
    const rCnt = prescriptions.value.filter(
      (r) => r.dispense_mode !== 'external_rx' && r.is_billable && !r.is_declined && Boolean(r.medicine_id)
    ).length
    return iCnt + rCnt
  })

  const vetMap = computed(() => {
    const m = new Map<string, MedicalVetOption>()
    for (const v of vets.value) m.set(v.id, v)
    return m
  })
  const getVetName = (id: string | null | undefined) => (id ? vetMap.value.get(id)?.name ?? '-' : '-')

  const resetDetail = () => {
    visit.value = null
    previousWeightKg.value = null
    problems.value = []
    vitalsList.value = []
    soap.value = null
    addenda.value = []
    items.value = []
    prescriptions.value = []
    consents.value = []
    linkedInvoice.value = null
  }

  const fetchActiveVisits = async () => {
    const seq = ++fetchSeq
    const branch = activeBranchId.value
    loading.value = true
    errorMsg.value = ''
    try {
      const { data, error } = await supabase
        .from('medical_visits')
        .select('*, pets(*, owners(id, branch_id, name, phone_wa))')
        .eq('branch_id', branch)
        .in('status', ['aktif', 'dirawat'])
        .order('check_in_at', { ascending: false })
        .limit(40)
      if (error) throw error
      if (seq !== fetchSeq || branch !== activeBranchId.value) return
      activeVisits.value = (data ?? []) as MedicalVisitRow[]
    } catch (err: any) {
      if (seq === fetchSeq) errorMsg.value = err?.message || 'Gagal memuat kunjungan aktif.'
    } finally {
      if (seq === fetchSeq) loading.value = false
    }
  }

  const fetchVisit = async (id: string) => {
    const seq = ++fetchSeq
    const branch = activeBranchId.value
    loading.value = true
    errorMsg.value = ''
    try {
      const [vRes, empRes, svcRes, medRes] = await Promise.all([
        supabase
          .from('medical_visits')
          .select('*, pets(*, owners(id, branch_id, name, phone_wa, address, customer_group, notes))')
          .eq('id', id)
          .maybeSingle(),
        supabase
          .from('employees')
          .select('id, name, role')
          .eq('branch_id', branch)
          .eq('is_active', true)
          .order('name'),
        supabase
          .from('services')
          .select('*')
          .eq('branch_id', branch)
          .eq('is_active', true)
          .order('name'),
        supabase
          .from('clinic_medicines')
          .select('*')
          .eq('branch_id', branch)
          .order('name'),
      ])

      if (vRes.error) throw vRes.error
      if (seq !== fetchSeq || branch !== activeBranchId.value) return

      vets.value = ((empRes.data ?? []) as MedicalVetOption[]).filter((e) =>
        VET_ROLES.has(String(e.role || '').trim().toLowerCase())
      )
      services.value = (svcRes.data ?? []) as ServiceItem[]
      medicines.value = (medRes.data ?? []) as ClinicMedicine[]

      const loadedVisit = (vRes.data as MedicalVisitRow | null) ?? null
      if (!loadedVisit) {
        resetDetail()
        errorMsg.value = 'Kunjungan medis tidak ditemukan.'
        return
      }
      visit.value = loadedVisit

      const [
        probRes,
        vitRes,
        soapRes,
        addRes,
        itemRes,
        rxRes,
        conRes,
        invRes,
        prevWRes,
      ] = await Promise.all([
        supabase
          .from('pet_problems')
          .select('*')
          .eq('pet_id', loadedVisit.pet_id)
          .order('created_at', { ascending: false }),
        supabase
          .from('visit_vitals')
          .select('*')
          .eq('visit_id', loadedVisit.id)
          .order('recorded_at', { ascending: false }),
        supabase
          .from('visit_soap')
          .select('*')
          .eq('visit_id', loadedVisit.id)
          .maybeSingle(),
        supabase
          .from('visit_addenda')
          .select('*')
          .eq('visit_id', loadedVisit.id)
          .order('created_at', { ascending: true }),
        supabase
          .from('visit_items')
          .select('*')
          .eq('visit_id', loadedVisit.id)
          .order('created_at', { ascending: true }),
        supabase
          .from('visit_prescriptions')
          .select('*')
          .eq('visit_id', loadedVisit.id)
          .order('created_at', { ascending: true }),
        supabase
          .from('informed_consents')
          .select('*')
          .eq('visit_id', loadedVisit.id)
          .order('created_at', { ascending: false }),
        // invoices tetap ketat per branch_id — hanya query jika cabang sama
        loadedVisit.branch_id === branch
          ? supabase
              .from('invoices')
              .select('id, branch_id, visit_id, status, total_amount, paid_amount, balance_due, payment_method, paid_at, created_at')
              .eq('visit_id', loadedVisit.id)
              .eq('branch_id', branch)
              .neq('status', 'void')
              .order('created_at', { ascending: false })
              .limit(1)
              .maybeSingle()
          : Promise.resolve({ data: null, error: null }),
        supabase
          .from('medical_visits')
          .select('weight_kg')
          .eq('pet_id', loadedVisit.pet_id)
          .neq('id', loadedVisit.id)
          .not('weight_kg', 'is', null)
          .lt('check_in_at', loadedVisit.check_in_at)
          .order('check_in_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
      ])

      if (seq !== fetchSeq || branch !== activeBranchId.value) return

      problems.value = (probRes.data ?? []) as PetProblemRow[]
      vitalsList.value = (vitRes.data ?? []) as VisitVitalsRow[]
      soap.value = (soapRes.data as VisitSoapRow | null) ?? null
      addenda.value = (addRes.data ?? []) as VisitAddendumRow[]
      items.value = (itemRes.data ?? []) as VisitItemRow[]
      prescriptions.value = (rxRes.data ?? []) as VisitPrescriptionRow[]
      consents.value = (conRes.data ?? []) as InformedConsentRow[]
      linkedInvoice.value = (invRes.data as LinkedInvoiceSummary | null) ?? null
      previousWeightKg.value =
        prevWRes.data && (prevWRes.data as { weight_kg?: number | null }).weight_kg != null
          ? Number((prevWRes.data as { weight_kg: number }).weight_kg)
          : null
    } catch (err: any) {
      if (seq === fetchSeq) errorMsg.value = err?.message || 'Gagal memuat detail pemeriksaan.'
    } finally {
      if (seq === fetchSeq) loading.value = false
    }
  }

  const refresh = () => {
    if (visitIdRef.value) return fetchVisit(visitIdRef.value)
    return fetchActiveVisits()
  }

  const saveVisitHeader = async (patch: {
    vet_staff_id?: string | null
    chief_complaint?: string | null
    weight_kg?: number | null
    discharge_notes?: string | null
    declined_care_notes?: string | null
    follow_up_date?: string | null
    status?: string
  }) => {
    if (!visit.value || !canWriteBranch.value) return false
    saving.value = true
    errorMsg.value = ''
    try {
      const { error } = await supabase
        .from('medical_visits')
        .update(patch)
        .eq('id', visit.value.id)
        .eq('branch_id', activeBranchId.value)
      if (error) throw error
      if (patch.weight_kg !== undefined && patch.weight_kg !== null && visit.value.pet_id) {
        await supabase
          .from('pets')
          .update({ last_weight_kg: patch.weight_kg })
          .eq('id', visit.value.pet_id)
          .eq('branch_id', activeBranchId.value)
      }
      await fetchVisit(visit.value.id)
      successMsg.value = 'Data kunjungan diperbarui.'
      return true
    } catch (err: any) {
      errorMsg.value = err?.message || 'Gagal menyimpan kunjungan.'
      return false
    } finally {
      saving.value = false
    }
  }

  const addProblem = async (payload: {
    problem_type: ProblemType
    title: string
    severity: ProblemSeverity
    notes: string
  }) => {
    if (!visit.value || !canWriteBranch.value || !payload.title.trim()) return false
    saving.value = true
    errorMsg.value = ''
    try {
      const { error } = await supabase.from('pet_problems').insert({
        pet_id: visit.value.pet_id,
        visit_id: visit.value.id,
        branch_id: activeBranchId.value,
        problem_type: payload.problem_type,
        title: payload.title.trim(),
        severity: payload.severity,
        status: payload.problem_type === 'chronic' ? 'chronic' : 'active',
        notes: payload.notes.trim() || null,
        noted_by: visit.value.vet_staff_id || null,
      })
      if (error) throw error
      await fetchVisit(visit.value.id)
      successMsg.value = 'Catatan masalah/alert pasien ditambahkan.'
      return true
    } catch (err: any) {
      errorMsg.value = err?.message || 'Gagal menambah problem list.'
      return false
    } finally {
      saving.value = false
    }
  }

  const addVitals = async (payload: {
    temperature_c: number | null
    heart_rate_bpm: number | null
    respiratory_rate_rpm: number | null
    crt_sec: number | null
    mucous_membrane: VisitVitalsRow['mucous_membrane']
    hydration_status: VisitVitalsRow['hydration_status']
    weight_kg: number | null
    bcs: VisitVitalsRow['bcs']
    mcs: VisitVitalsRow['mcs']
    pain_score: number | null
    mentation: VisitVitalsRow['mentation']
    notes: string
  }) => {
    if (!visit.value || !canWriteBranch.value) return false
    saving.value = true
    errorMsg.value = ''
    try {
      const delta = calculateDeltaWeightPct(payload.weight_kg, previousWeightKg.value)
      const { error } = await supabase.from('visit_vitals').insert({
        visit_id: visit.value.id,
        branch_id: activeBranchId.value,
        recorded_by: visit.value.vet_staff_id || null,
        temperature_c: payload.temperature_c,
        heart_rate_bpm: payload.heart_rate_bpm,
        respiratory_rate_rpm: payload.respiratory_rate_rpm,
        crt_sec: payload.crt_sec,
        mucous_membrane: payload.mucous_membrane,
        hydration_status: payload.hydration_status,
        weight_kg: payload.weight_kg,
        prev_weight_kg: previousWeightKg.value,
        delta_weight_pct: delta,
        bcs: payload.bcs,
        mcs: payload.mcs,
        pain_score: payload.pain_score,
        mentation: payload.mentation,
        notes: payload.notes.trim() || null,
      })
      if (error) throw error

      if (payload.weight_kg !== null && payload.weight_kg > 0) {
        if (!visit.value.is_locked) {
          await supabase
            .from('medical_visits')
            .update({ weight_kg: payload.weight_kg })
            .eq('id', visit.value.id)
            .eq('branch_id', activeBranchId.value)
        }
        await supabase
          .from('pets')
          .update({ last_weight_kg: payload.weight_kg })
          .eq('id', visit.value.pet_id)
          .eq('branch_id', activeBranchId.value)
      }

      await fetchVisit(visit.value.id)
      successMsg.value = 'Tanda vital & skor WSAVA disimpan.'
      return true
    } catch (err: any) {
      errorMsg.value = err?.message || 'Gagal menyimpan tanda vital.'
      return false
    } finally {
      saving.value = false
    }
  }

  const saveSoap = async (payload: {
    subjective: string
    history_notes: string
    objective: string
    pe_systems: PeSystemsMap
    assessment: string
    diagnosis_code: string | null
    diagnosis_label: string | null
    differentials: DifferentialItem[]
    plan: string
    diagnostics_plan: string
    client_instructions: string
    prognosis: PrognosisStatus | null
    follow_up_date: string | null
    follow_up_notes: string
    vet_staff_id: string | null
  }) => {
    if (!visit.value || !canEditClinical.value) return false
    saving.value = true
    errorMsg.value = ''
    try {
      const row = {
        visit_id: visit.value.id,
        branch_id: activeBranchId.value,
        subjective: payload.subjective.trim() || null,
        history_notes: payload.history_notes.trim() || null,
        objective: payload.objective.trim() || null,
        pe_systems: payload.pe_systems,
        assessment: payload.assessment.trim() || null,
        diagnosis_code: payload.diagnosis_code?.trim() || null,
        diagnosis_label: payload.diagnosis_label?.trim() || null,
        differentials: payload.differentials,
        plan: payload.plan.trim() || null,
        diagnostics_plan: payload.diagnostics_plan.trim() || null,
        client_instructions: payload.client_instructions.trim() || null,
        prognosis: payload.prognosis,
        follow_up_date: payload.follow_up_date || null,
        follow_up_notes: payload.follow_up_notes.trim() || null,
        vet_staff_id: payload.vet_staff_id || null,
      }

      const { error } = await supabase.from('visit_soap').upsert(row, { onConflict: 'visit_id' })
      if (error) throw error

      const dxSummary = [row.diagnosis_code, row.diagnosis_label].filter(Boolean).join(' - ') || row.assessment
      await supabase
        .from('medical_visits')
        .update({
          diagnosis: dxSummary || null,
          follow_up_date: row.follow_up_date,
          vet_staff_id: row.vet_staff_id,
          soap_summary_cached: [row.subjective, dxSummary, row.plan].filter(Boolean).join(' | ').slice(0, 600) || null,
        })
        .eq('id', visit.value.id)
        .eq('branch_id', activeBranchId.value)

      await fetchVisit(visit.value.id)
      successMsg.value = 'Catatan SOAP berhasil disimpan.'
      return true
    } catch (err: any) {
      errorMsg.value = err?.message || 'Gagal menyimpan SOAP.'
      return false
    } finally {
      saving.value = false
    }
  }

  const lockSoapAndVisit = async () => {
    if (!visit.value || !canEditClinical.value) return false
    saving.value = true
    errorMsg.value = ''
    try {
      const now = new Date().toISOString()
      const lockerId = visit.value.vet_staff_id || null

      if (soap.value) {
        const { error: sErr } = await supabase
          .from('visit_soap')
          .update({ is_locked: true, locked_at: now, locked_by: lockerId })
          .eq('visit_id', visit.value.id)
          .eq('branch_id', activeBranchId.value)
        if (sErr) throw sErr
      } else {
        const { error: sErr } = await supabase.from('visit_soap').insert({
          visit_id: visit.value.id,
          branch_id: activeBranchId.value,
          vet_staff_id: lockerId,
          is_locked: true,
          locked_at: now,
          locked_by: lockerId,
        })
        if (sErr) throw sErr
      }

      const { error: vErr } = await supabase
        .from('medical_visits')
        .update({ is_locked: true, locked_at: now, locked_by: lockerId, status: 'selesai', check_out_at: now })
        .eq('id', visit.value.id)
        .eq('branch_id', activeBranchId.value)
      if (vErr) throw vErr

      if (visit.value.queue_id) {
        await supabase
          .from('queues')
          .update({ status: 'selesai', completed_at: now })
          .eq('id', visit.value.queue_id)
          .eq('branch_id', activeBranchId.value)
      }

      invalidateCache(`medical:${activeBranchId.value}:`)
      await fetchVisit(visit.value.id)
      successMsg.value = 'SOAP & kunjungan dikunci permanen. Koreksi selanjutnya melalui Addendum.'
      return true
    } catch (err: any) {
      errorMsg.value = err?.message || 'Gagal mengunci SOAP.'
      return false
    } finally {
      saving.value = false
    }
  }

  const addAddendum = async (addendumType: AddendumType, content: string) => {
    if (!visit.value || !canWriteBranch.value || !content.trim()) return false
    saving.value = true
    errorMsg.value = ''
    try {
      const { error } = await supabase.from('visit_addenda').insert({
        visit_id: visit.value.id,
        soap_id: soap.value?.id ?? null,
        branch_id: activeBranchId.value,
        addendum_type: addendumType,
        content: content.trim(),
        author_staff_id: visit.value.vet_staff_id || null,
      })
      if (error) throw error
      await fetchVisit(visit.value.id)
      successMsg.value = 'Addendum berhasil ditambahkan (permanen).'
      return true
    } catch (err: any) {
      errorMsg.value = err?.message || 'Gagal menambahkan addendum.'
      return false
    } finally {
      saving.value = false
    }
  }

  const addVisitItem = async (payload: {
    item_type: VisitBillableItemType
    reference_id: string | null
    description: string
    unit: string | null
    qty: number
    unit_price: number
    staff_id: string | null
    is_billable: boolean
    is_declined: boolean
    decline_reason: string | null
  }) => {
    if (!visit.value || !canWriteBranch.value || !payload.description.trim() || payload.qty <= 0) return false
    saving.value = true
    errorMsg.value = ''
    try {
      const { error } = await supabase.from('visit_items').insert({
        visit_id: visit.value.id,
        branch_id: activeBranchId.value,
        item_type: payload.item_type,
        reference_id: payload.reference_id,
        description: payload.description.trim(),
        unit: payload.unit,
        qty: payload.qty,
        unit_price: payload.unit_price,
        staff_id: payload.staff_id || visit.value.vet_staff_id || null,
        is_billable: payload.is_billable,
        is_declined: payload.is_declined,
        decline_reason: payload.decline_reason?.trim() || null,
      })
      if (error) throw error
      await fetchVisit(visit.value.id)
      successMsg.value = 'Tindakan/item ditambahkan.'
      return true
    } catch (err: any) {
      errorMsg.value = err?.message || 'Gagal menambah tindakan.'
      return false
    } finally {
      saving.value = false
    }
  }

  const deleteVisitItem = async (id: string) => {
    if (!visit.value || !canWriteBranch.value) return
    errorMsg.value = ''
    const { error } = await supabase
      .from('visit_items')
      .delete()
      .eq('id', id)
      .eq('branch_id', activeBranchId.value)
    if (error) errorMsg.value = error.message
    else await fetchVisit(visit.value.id)
  }

  const addPrescription = async (payload: {
    medicine_id: string | null
    drug_name: string
    dispense_mode: PrescriptionDispenseMode
    is_compounded: boolean
    compound_notes: string | null
    dose_value: number | null
    dose_unit: string | null
    frequency: string | null
    duration_days: number | null
    route: string | null
    total_qty: number
    qty_unit: string | null
    unit_price: number
    sig_label: string | null
    is_billable: boolean
    is_declined: boolean
    decline_reason: string | null
  }) => {
    if (!visit.value || !canWriteBranch.value || !payload.drug_name.trim() || payload.total_qty <= 0) return false
    saving.value = true
    errorMsg.value = ''
    try {
      const { error } = await supabase.from('visit_prescriptions').insert({
        visit_id: visit.value.id,
        branch_id: activeBranchId.value,
        medicine_id: payload.medicine_id,
        drug_name: payload.drug_name.trim(),
        dispense_mode: payload.dispense_mode,
        is_compounded: payload.is_compounded,
        compound_notes: payload.compound_notes?.trim() || null,
        dose_value: payload.dose_value,
        dose_unit: payload.dose_unit?.trim() || null,
        frequency: payload.frequency?.trim() || null,
        duration_days: payload.duration_days,
        route: payload.route?.trim() || null,
        total_qty: payload.total_qty,
        qty_unit: payload.qty_unit?.trim() || null,
        unit_price: payload.dispense_mode === 'external_rx' ? 0 : payload.unit_price,
        sig_label: payload.sig_label?.trim() || null,
        prescribed_by: visit.value.vet_staff_id || null,
        is_billable: payload.dispense_mode === 'external_rx' ? false : payload.is_billable,
        is_declined: payload.is_declined,
        decline_reason: payload.decline_reason?.trim() || null,
      })
      if (error) throw error
      await fetchVisit(visit.value.id)
      successMsg.value = 'Resep/obat berhasil ditambahkan (stok dipotong saat checkout POS).'
      return true
    } catch (err: any) {
      errorMsg.value = err?.message || 'Gagal menambah resep.'
      return false
    } finally {
      saving.value = false
    }
  }

  const deletePrescription = async (id: string) => {
    if (!visit.value || !canWriteBranch.value) return
    errorMsg.value = ''
    const { error } = await supabase
      .from('visit_prescriptions')
      .delete()
      .eq('id', id)
      .eq('branch_id', activeBranchId.value)
    if (error) errorMsg.value = error.message
    else await fetchVisit(visit.value.id)
  }

  const sendVisitToBilling = async (): Promise<SendVisitToBillingResult | null> => {
    if (!visit.value || !canWriteBranch.value) return null
    sendingBilling.value = true
    errorMsg.value = ''
    successMsg.value = ''
    try {
      const actor = profile.value?.name || profile.value?.email || 'vet'
      const { data, error } = await supabase.rpc('send_visit_to_billing', {
        p_visit_id: visit.value.id,
        p_branch_id: activeBranchId.value,
        p_actor_name: actor,
      })
      if (error) throw error
      const res = data as SendVisitToBillingResult
      invalidateCache(`medical:${activeBranchId.value}:`)
      invalidateCache(`billing:${activeBranchId.value}:`)
      invalidateCache(`pos:${activeBranchId.value}:`)
      invalidateCache(`drafts:${activeBranchId.value}:`)
      await fetchVisit(visit.value.id)
      successMsg.value =
        res.action === 'updated'
          ? `Draft tagihan POS diperbarui (${res.item_count} item).`
          : `Tagihan berhasil dikirim sebagai Draft ke Kasir POS (${res.item_count} item).`
      return res
    } catch (err: any) {
      errorMsg.value = err?.message || 'Gagal mengirim tagihan ke Kasir POS.'
      return null
    } finally {
      sendingBilling.value = false
    }
  }

  watch(
    [visitIdRef, activeBranchId],
    ([newId]) => {
      errorMsg.value = ''
      successMsg.value = ''
      if (newId) fetchVisit(newId)
      else {
        resetDetail()
        fetchActiveVisits()
      }
    },
    { immediate: true }
  )

  return {
    activeBranchId,
    activeBranch,
    loading,
    saving,
    sendingBilling,
    errorMsg,
    successMsg,
    activeVisits,
    visit,
    previousWeightKg,
    computedDeltaWeightPct,
    latestVitals,
    problems,
    vitalsList,
    soap,
    addenda,
    items,
    prescriptions,
    consents,
    linkedInvoice,
    vets,
    services,
    medicines,
    isReadOnlyBranch,
    isLocked,
    canEditClinical,
    canWriteBranch,
    billableTotal,
    billableCount,
    getVetName,
    refresh,
    saveVisitHeader,
    addProblem,
    addVitals,
    saveSoap,
    lockSoapAndVisit,
    addAddendum,
    addVisitItem,
    deleteVisitItem,
    addPrescription,
    deletePrescription,
    sendVisitToBilling,
  }
}
