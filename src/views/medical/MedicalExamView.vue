<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  AlertTriangle,
  Copy,
  Eye,
  Lock,
  Plus,
  Printer,
  RefreshCw,
  Save,
  Send,
  Stethoscope,
  Trash2,
  X,
  ArrowRight,
  ExternalLink,
} from 'lucide-vue-next'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useMedicalVisit } from '@/composables/useMedicalVisit'
import { useI18n } from '@/composables/useI18n'
import {
  FREQUENCY_PRESETS,
  PE_SYSTEMS_TEMPLATE,
  ROUTE_PRESETS,
  evaluateVitalFlag,
  formatDeltaWeightPct,
  formatPetAge,
  formatPrescriptionDoseText,
  formatPrescriptionLabelText,
  formatVisitResumeText,
  getAddendumTypeLabel,
  getBcsLabel,
  getDispenseModeLabel,
  getMcsLabel,
  getPainScoreLabel,
  getTriageBadgeClass,
  getTriageLabel,
  getVitalFlagClass,
  getVitalReference,
  searchDiagnosisSeed,
} from '@/utils/medical'
import type {
  AddendumType,
  DifferentialItem,
  PeSystemsMap,
  PrescriptionDispenseMode,
  ProblemSeverity,
  ProblemType,
  PrognosisStatus,
  VisitBillableItemType,
  VisitPrescriptionRow,
  VisitVitalsRow,
  WsavaBcsScore,
  WsavaMcsStatus,
} from '@/types/medical'

const route = useRoute()
const router = useRouter()
const { locale } = useI18n()

const visitIdParam = computed(() => {
  const raw = route.params.visitId
  return typeof raw === 'string' && raw.trim() ? raw.trim() : null
})

const {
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
} = useMedicalVisit(visitIdParam)

const formatIDR = (val: number) =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(val || 0)

// ---------------- Toast Copy Helper ----------------
const copyNotice = ref('')
const copyText = async (text: string, label: string) => {
  try {
    await navigator.clipboard.writeText(text)
    copyNotice.value = `${label} disalin ke clipboard.`
    setTimeout(() => (copyNotice.value = ''), 3000)
  } catch {
    errorMsg.value = 'Gagal menyalin ke clipboard.'
  }
}

const printPlainText = (title: string, text: string) => {
  const win = window.open('', '_blank', 'width=420,height=640')
  if (!win) {
    errorMsg.value = 'Pop-up cetak diblokir browser.'
    return
  }
  const esc = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  win.document.write(
    `<!doctype html><html><head><title>${title}</title><style>body{font-family:monospace;white-space:pre-wrap;padding:16px;font-size:12px;line-height:1.45}@media print{body{padding:0}}</style></head><body>${esc}</body></html>`
  )
  win.document.close()
  win.focus()
  win.print()
}

// ---------------- Problem List Form ----------------
const probType = ref<ProblemType>('alert')
const probSeverity = ref<ProblemSeverity>('high')
const probTitle = ref('')
const probNotes = ref('')

const handleAddProblem = async () => {
  const ok = await addProblem({
    problem_type: probType.value,
    title: probTitle.value,
    severity: probSeverity.value,
    notes: probNotes.value,
  })
  if (ok) {
    probTitle.value = ''
    probNotes.value = ''
  }
}

// ---------------- Vitals Form ----------------
const vTemp = ref<number | undefined>(undefined)
const vHr = ref<number | undefined>(undefined)
const vRr = ref<number | undefined>(undefined)
const vCrt = ref<number | undefined>(undefined)
const vMm = ref<NonNullable<VisitVitalsRow['mucous_membrane']> | ''>('')
const vHydr = ref<NonNullable<VisitVitalsRow['hydration_status']> | ''>('')
const vWeight = ref<number | undefined>(undefined)
const vBcs = ref<WsavaBcsScore | ''>('')
const vMcs = ref<WsavaMcsStatus | ''>('')
const vPain = ref<number | undefined>(undefined)
const vMentation = ref<NonNullable<VisitVitalsRow['mentation']> | ''>('')
const vNotes = ref('')

const vitalRef = computed(() => getVitalReference(visit.value?.pets?.species))

const handleAddVitals = async () => {
  const ok = await addVitals({
    temperature_c: vTemp.value ?? null,
    heart_rate_bpm: vHr.value ?? null,
    respiratory_rate_rpm: vRr.value ?? null,
    crt_sec: vCrt.value ?? null,
    mucous_membrane: vMm.value || null,
    hydration_status: vHydr.value || null,
    weight_kg: vWeight.value ?? null,
    bcs: vBcs.value ? (Number(vBcs.value) as WsavaBcsScore) : null,
    mcs: vMcs.value || null,
    pain_score: vPain.value ?? null,
    mentation: vMentation.value || null,
    notes: vNotes.value,
  })
  if (ok) {
    vTemp.value = undefined
    vHr.value = undefined
    vRr.value = undefined
    vCrt.value = undefined
    vNotes.value = ''
  }
}

// ---------------- SOAP Form ----------------
const sVetId = ref('')
const sSubjective = ref('')
const sHistory = ref('')
const sObjective = ref('')
const sPeSystems = ref<PeSystemsMap>({})
const sAssessment = ref('')
const sDxCode = ref('')
const sDxLabel = ref('')
const sDxQuery = ref('')
const sDifferentials = ref<DifferentialItem[]>([])
const newDiffLabel = ref('')
const sPlan = ref('')
const sDiagnostics = ref('')
const sClientInstr = ref('')
const sPrognosis = ref<PrognosisStatus | ''>('')
const sFollowUpDate = ref('')
const sFollowUpNotes = ref('')

watch(
  [visit, soap],
  ([v, sp]) => {
    sVetId.value = sp?.vet_staff_id || v?.vet_staff_id || ''
    sSubjective.value = sp?.subjective || v?.chief_complaint || ''
    sHistory.value = sp?.history_notes || ''
    sObjective.value = sp?.objective || ''
    sPeSystems.value = sp?.pe_systems ? { ...sp.pe_systems } : {}
    sAssessment.value = sp?.assessment || ''
    sDxCode.value = sp?.diagnosis_code || ''
    sDxLabel.value = sp?.diagnosis_label || ''
    sDifferentials.value = Array.isArray(sp?.differentials) ? [...sp.differentials] : []
    sPlan.value = sp?.plan || ''
    sDiagnostics.value = sp?.diagnostics_plan || ''
    sClientInstr.value = sp?.client_instructions || v?.discharge_notes || ''
    sPrognosis.value = sp?.prognosis || ''
    sFollowUpDate.value = sp?.follow_up_date || v?.follow_up_date || ''
    sFollowUpNotes.value = sp?.follow_up_notes || ''
  },
  { immediate: true }
)

const dxSuggestions = computed(() =>
  sDxQuery.value.trim() ? searchDiagnosisSeed(sDxQuery.value, visit.value?.pets?.species, 8) : []
)

const pickDiagnosis = (code: string, label: string) => {
  sDxCode.value = code
  sDxLabel.value = label
  sDxQuery.value = ''
}

const addDifferential = () => {
  const lbl = newDiffLabel.value.trim()
  if (!lbl) return
  sDifferentials.value.push({ label: lbl, likelihood: 'possible' })
  newDiffLabel.value = ''
}

const removeDifferential = (idx: number) => {
  sDifferentials.value.splice(idx, 1)
}

const setPeStatus = (key: string, status: 'normal' | 'abnormal' | 'not_examined') => {
  sPeSystems.value = {
    ...sPeSystems.value,
    [key]: { status, notes: sPeSystems.value[key]?.notes ?? '' },
  }
}

const handleSaveSoap = () =>
  saveSoap({
    subjective: sSubjective.value,
    history_notes: sHistory.value,
    objective: sObjective.value,
    pe_systems: sPeSystems.value,
    assessment: sAssessment.value,
    diagnosis_code: sDxCode.value || null,
    diagnosis_label: sDxLabel.value || null,
    differentials: sDifferentials.value,
    plan: sPlan.value,
    diagnostics_plan: sDiagnostics.value,
    client_instructions: sClientInstr.value,
    prognosis: sPrognosis.value || null,
    follow_up_date: sFollowUpDate.value || null,
    follow_up_notes: sFollowUpNotes.value,
    vet_staff_id: sVetId.value || null,
  })

const handleLockSoap = async () => {
  if (!window.confirm('Kunci SOAP & kunjungan secara permanen? Setelah dikunci, koreksi hanya dapat dilakukan lewat Addendum.')) {
    return
  }
  await handleSaveSoap()
  await lockSoapAndVisit()
}

// ---------------- Addendum ----------------
const addType = ref<AddendumType>('amendment')
const addContent = ref('')
const handleAddAddendum = async () => {
  const ok = await addAddendum(addType.value, addContent.value)
  if (ok) addContent.value = ''
}

// ---------------- Prescription Form ----------------
const rxMode = ref<PrescriptionDispenseMode>('take_home')
const rxMedicineId = ref('')
const rxDrugName = ref('')
const rxCompounded = ref(false)
const rxCompoundNotes = ref('')
const rxDoseVal = ref<number | undefined>(undefined)
const rxDoseUnit = ref('ml')
const rxFreq = ref('BID (2x/hr)')
const rxDays = ref<number | undefined>(3)
const rxRoute = ref('PO')
const rxQty = ref<number>(1)
const rxQtyUnit = ref('tablet')
const rxPrice = ref<number>(0)
const rxSig = ref('')
const rxBillable = ref(true)
const rxDeclined = ref(false)
const rxDeclineReason = ref('')

const onPickMedicine = () => {
  const med = medicines.value.find((m) => m.id === rxMedicineId.value)
  if (!med) return
  rxDrugName.value = med.name
  rxQtyUnit.value = med.base_unit
  rxPrice.value = Number(med.unit_price || 0)
}

const handleAddRx = async () => {
  const ok = await addPrescription({
    medicine_id: rxMode.value === 'external_rx' ? null : rxMedicineId.value || null,
    drug_name: rxDrugName.value,
    dispense_mode: rxMode.value,
    is_compounded: rxCompounded.value,
    compound_notes: rxCompoundNotes.value || null,
    dose_value: rxDoseVal.value ?? null,
    dose_unit: rxDoseUnit.value || null,
    frequency: rxFreq.value || null,
    duration_days: rxDays.value ?? null,
    route: rxRoute.value || null,
    total_qty: rxQty.value,
    qty_unit: rxQtyUnit.value || null,
    unit_price: rxPrice.value,
    sig_label: rxSig.value || null,
    is_billable: rxBillable.value,
    is_declined: rxDeclined.value,
    decline_reason: rxDeclineReason.value || null,
  })
  if (ok) {
    rxMedicineId.value = ''
    rxDrugName.value = ''
    rxCompounded.value = false
    rxCompoundNotes.value = ''
    rxQty.value = 1
    rxPrice.value = 0
    rxSig.value = ''
    rxDeclined.value = false
    rxDeclineReason.value = ''
  }
}

const buildLabelText = (rx: VisitPrescriptionRow) =>
  formatPrescriptionLabelText({
    clinicName: 'Alpha Petshop & Vet Clinic',
    branchName: activeBranch.value.name,
    ownerName: visit.value?.pets?.owners?.name || '-',
    petName: visit.value?.pets?.name || '-',
    species: visit.value?.pets?.species || '-',
    dateText: new Date(visit.value?.check_in_at || Date.now()).toLocaleDateString('id-ID'),
    vetName: getVetName(visit.value?.vet_staff_id),
    drugName: rx.drug_name,
    dispenseMode: rx.dispense_mode,
    isCompounded: rx.is_compounded,
    compoundNotes: rx.compound_notes,
    doseText: formatPrescriptionDoseText(rx.dose_value, rx.dose_unit, rx.frequency, rx.route, rx.duration_days),
    frequency: rx.frequency,
    durationDays: rx.duration_days,
    route: rx.route,
    totalQtyText: `${rx.total_qty} ${rx.qty_unit || ''}`.trim(),
    sigLabel: rx.sig_label,
  })

// ---------------- Billable Service / Item Form ----------------
const itType = ref<VisitBillableItemType>('service')
const itRefId = ref('')
const itDesc = ref('')
const itUnit = ref('tindakan')
const itQty = ref(1)
const itPrice = ref(0)
const itBillable = ref(true)
const itDeclined = ref(false)
const itDeclineReason = ref('')

const onPickService = () => {
  const svc = services.value.find((s) => s.id === itRefId.value)
  if (!svc) return
  itDesc.value = svc.name
  itPrice.value = Number(svc.price || 0)
  itUnit.value = 'tindakan'
}

const handleAddItem = async () => {
  const ok = await addVisitItem({
    item_type: itType.value,
    reference_id: itRefId.value || null,
    description: itDesc.value,
    unit: itUnit.value || null,
    qty: itQty.value,
    unit_price: itPrice.value,
    staff_id: sVetId.value || visit.value?.vet_staff_id || null,
    is_billable: itBillable.value,
    is_declined: itDeclined.value,
    decline_reason: itDeclineReason.value || null,
  })
  if (ok) {
    itRefId.value = ''
    itDesc.value = ''
    itQty.value = 1
    itPrice.value = 0
    itDeclined.value = false
    itDeclineReason.value = ''
  }
}

// ---------------- Resume Medis ----------------
const resumeText = computed(() => {
  if (!visit.value) return ''
  const declined = [
    ...items.value.filter((i) => i.is_declined).map((i) => i.description),
    ...prescriptions.value.filter((r) => r.is_declined).map((r) => r.drug_name),
  ]
  return formatVisitResumeText(
    {
      clinicName: 'Alpha Petshop & Vet Clinic',
      branchName: activeBranch.value.name,
      visitNumber: visit.value.visit_number,
      visitDate: new Date(visit.value.check_in_at).toLocaleString('id-ID'),
      ownerName: visit.value.pets?.owners?.name || '-',
      ownerPhone: visit.value.pets?.owners?.phone_wa,
      petName: visit.value.pets?.name || '-',
      species: visit.value.pets?.species || '-',
      breed: visit.value.pets?.breed,
      ageText: formatPetAge(visit.value.pets?.dob, visit.value.pets?.age, locale.value),
      gender: visit.value.pets?.gender,
      vetName: getVetName(sVetId.value || visit.value.vet_staff_id),
      weightKg: latestVitals.value?.weight_kg ?? visit.value.weight_kg,
      deltaWeightPct: latestVitals.value?.delta_weight_pct ?? computedDeltaWeightPct.value,
      temperatureC: latestVitals.value?.temperature_c,
      heartRateBpm: latestVitals.value?.heart_rate_bpm,
      respiratoryRateRpm: latestVitals.value?.respiratory_rate_rpm,
      bcs: latestVitals.value?.bcs,
      mcs: latestVitals.value?.mcs,
      chiefComplaint: sSubjective.value || visit.value.chief_complaint,
      diagnosisCode: sDxCode.value || soap.value?.diagnosis_code,
      diagnosisLabel: sDxLabel.value || soap.value?.diagnosis_label || visit.value.diagnosis,
      assessment: sAssessment.value || soap.value?.assessment,
      plan: sPlan.value || soap.value?.plan,
      clientInstructions: sClientInstr.value || soap.value?.client_instructions,
      prognosis: (sPrognosis.value as PrognosisStatus) || soap.value?.prognosis || null,
      followUpDate: sFollowUpDate.value || visit.value.follow_up_date,
      prescriptions: prescriptions.value,
      declinedItems: declined,
    },
    locale.value
  )
})

const handleSendToBilling = async () => {
  await sendVisitToBilling()
}
</script>

<template>
  <div class="space-y-4">
    <!-- ==================== MODE TANPA :visitId ==================== -->
    <template v-if="!visitIdParam">
      <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 class="text-2xl font-semibold tracking-tight">Pemeriksaan (SOAP)</h1>
          <p class="text-sm text-muted-foreground">
            Pilih kunjungan aktif di {{ activeBranch.name }} atau mulai dari Antrean Klinik.
          </p>
        </div>
        <div class="flex gap-2">
          <Button variant="outline" size="sm" class="h-9 gap-1.5" @click="refresh">
            <RefreshCw class="h-4 w-4" :class="loading ? 'animate-spin' : ''" />
            <span>Muat Ulang</span>
          </Button>
          <Button size="sm" class="h-9" @click="router.push('/medical/queue')">
            Ke Antrean Klinik
          </Button>
        </div>
      </div>

      <Card>
        <CardContent class="p-0 overflow-x-auto">
          <div v-if="loading" class="p-8 text-center text-sm text-muted-foreground">Memuat kunjungan aktif...</div>
          <div v-else-if="activeVisits.length === 0" class="p-8 text-center text-sm text-muted-foreground">
            Belum ada kunjungan aktif di cabang ini. Buka <strong>Antrean Klinik</strong> lalu klik <strong>Periksa</strong>.
          </div>
          <table v-else class="w-full text-sm">
            <thead class="border-b border-border text-xs text-muted-foreground bg-muted/30">
              <tr>
                <th class="text-left font-medium px-3 py-2.5">Kode / Waktu</th>
                <th class="text-left font-medium px-3 py-2.5">Pasien & Pemilik</th>
                <th class="text-left font-medium px-3 py-2.5">Triage / Keluhan</th>
                <th class="text-left font-medium px-3 py-2.5">Dokter</th>
                <th class="text-right font-medium px-3 py-2.5">Aksi</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="v in activeVisits"
                :key="v.id"
                class="border-b border-border last:border-0 hover:bg-muted/20 cursor-pointer"
                @click="router.push(`/medical/exam/${v.id}`)"
              >
                <td class="px-3 py-3 whitespace-nowrap">
                  <div class="font-mono text-xs font-semibold">{{ v.visit_number || v.id.slice(0, 8).toUpperCase() }}</div>
                  <div class="text-[11px] text-muted-foreground">{{ new Date(v.check_in_at).toLocaleString('id-ID') }}</div>
                </td>
                <td class="px-3 py-3">
                  <div class="font-medium">{{ v.pets?.name || '-' }}</div>
                  <div class="text-xs text-muted-foreground">{{ v.pets?.species }} • {{ v.pets?.owners?.name || '-' }}</div>
                </td>
                <td class="px-3 py-3">
                  <span class="inline-flex px-1.5 py-0.5 rounded text-[10px] font-semibold border mr-1.5" :class="getTriageBadgeClass(v.triage_level)">
                    {{ getTriageLabel(v.triage_level, locale) }}
                  </span>
                  <span class="text-xs">{{ v.chief_complaint || '-' }}</span>
                </td>
                <td class="px-3 py-3 text-xs">{{ getVetName(v.vet_staff_id) }}</td>
                <td class="px-3 py-3 text-right">
                  <Button size="sm" variant="outline" class="h-8 gap-1 text-xs">
                    <span>Lanjutkan</span>
                    <ArrowRight class="h-3.5 w-3.5" />
                  </Button>
                </td>
              </tr>
            </tbody>
          </table>
        </CardContent>
      </Card>
    </template>

    <!-- ==================== MODE DETAIL :visitId ==================== -->
    <template v-else>
      <div v-if="loading && !visit" class="p-10 text-center text-sm text-muted-foreground">Memuat rekam pemeriksaan...</div>

      <div v-else-if="!visit" class="p-10 text-center space-y-3">
        <p class="text-sm text-destructive">{{ errorMsg || 'Kunjungan tidak ditemukan.' }}</p>
        <Button variant="outline" size="sm" @click="router.push('/medical/queue')">Kembali ke Antrean</Button>
      </div>

      <template v-else>
        <!-- Header Pasien & Action Bar -->
        <div class="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div class="space-y-1">
            <div class="flex flex-wrap items-center gap-2">
              <h1 class="text-xl sm:text-2xl font-semibold tracking-tight flex items-center gap-2">
                <Stethoscope class="h-5 w-5 text-primary" />
                <span>{{ visit.pets?.name || 'Pasien' }}</span>
              </h1>
              <span class="text-xs font-mono px-2 py-0.5 rounded bg-muted text-muted-foreground">
                {{ visit.visit_number || visit.id.slice(0, 8).toUpperCase() }}
              </span>
              <span class="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold border" :class="getTriageBadgeClass(visit.triage_level)">
                {{ getTriageLabel(visit.triage_level, locale) }}
              </span>
              <span v-if="isLocked" class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                <Lock class="h-3 w-3" /> Terkunci
              </span>
              <span v-if="isReadOnlyBranch" class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                <Eye class="h-3 w-3" /> Read-Only ({{ visit.branch_id.toUpperCase() }})
              </span>
            </div>
            <p class="text-xs sm:text-sm text-muted-foreground">
              {{ visit.pets?.species }} {{ visit.pets?.breed ? `• ${visit.pets.breed}` : '' }}
              • {{ formatPetAge(visit.pets?.dob, visit.pets?.age, locale) }}
              • Pemilik: <strong>{{ visit.pets?.owners?.name || '-' }}</strong>
              <span v-if="visit.pets?.owners?.phone_wa"> ({{ visit.pets.owners.phone_wa }})</span>
              <span v-if="visit.pets?.microchip_no"> • Chip: {{ visit.pets.microchip_no }}</span>
            </p>
          </div>
          <div class="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" class="h-9 gap-1.5" @click="copyText(resumeText, 'Resume medis')">
              <Copy class="h-4 w-4" />
              <span>Salin Resume WA</span>
            </Button>
            <Button variant="outline" size="sm" class="h-9 gap-1.5" @click="printPlainText('Resume Medis', resumeText)">
              <Printer class="h-4 w-4" />
              <span>Cetak Resume</span>
            </Button>
            <Button
              v-if="canEditClinical"
              variant="outline"
              size="sm"
              class="h-9 gap-1.5"
              :disabled="saving"
              @click="handleLockSoap"
            >
              <Lock class="h-4 w-4" />
              <span>Kunci SOAP</span>
            </Button>
          </div>
        </div>

        <!-- Alerts -->
        <div v-if="errorMsg" class="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-sm text-destructive flex justify-between gap-2">
          <span>{{ errorMsg }}</span><button type="button" @click="errorMsg = ''"><X class="h-4 w-4" /></button>
        </div>
        <div v-if="successMsg || copyNotice" class="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-sm text-emerald-700 dark:text-emerald-300 flex justify-between gap-2">
          <span>{{ successMsg || copyNotice }}</span><button type="button" @click="successMsg = ''; copyNotice = ''"><X class="h-4 w-4" /></button>
        </div>

        <!-- 1. Signalment Alerts & Problem List -->
        <Card>
          <CardHeader class="py-3 border-b border-border">
            <CardTitle class="text-sm flex items-center gap-2">
              <AlertTriangle class="h-4 w-4 text-amber-500" />
              <span>Master Problem List & Peringatan Klinis</span>
            </CardTitle>
          </CardHeader>
          <CardContent class="p-4 space-y-3">
            <div class="flex flex-wrap gap-1.5">
              <span v-if="visit.pets?.allergies" class="px-2 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300">
                Alergi: {{ visit.pets.allergies }}
              </span>
              <span v-for="flag in (visit.pets?.behavior_flags || [])" :key="flag" class="px-2 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                {{ flag }}
              </span>
              <span
                v-for="pr in problems"
                :key="pr.id"
                class="px-2 py-0.5 rounded-full text-xs border"
                :class="pr.severity === 'critical' || pr.severity === 'high' ? 'border-red-300 bg-red-50 text-red-800 dark:bg-red-950/40 dark:text-red-300' : 'border-border bg-muted text-foreground'"
              >
                [{{ pr.problem_type }}] {{ pr.title }}
              </span>
              <span v-if="!visit.pets?.allergies && !(visit.pets?.behavior_flags?.length) && problems.length === 0" class="text-xs text-muted-foreground">
                Belum ada alert atau riwayat masalah kronis.
              </span>
            </div>
            <div v-if="canWriteBranch" class="grid gap-2 sm:grid-cols-5">
              <select v-model="probType" class="h-8 rounded-md border border-input bg-background px-2 text-xs">
                <option value="alert">Alert</option>
                <option value="allergy">Alergi</option>
                <option value="problem">Problem</option>
                <option value="chronic">Kronis</option>
                <option value="surgical_history">Riwayat Operasi</option>
              </select>
              <select v-model="probSeverity" class="h-8 rounded-md border border-input bg-background px-2 text-xs">
                <option value="critical">Kritis</option>
                <option value="high">Tinggi</option>
                <option value="moderate">Sedang</option>
                <option value="low">Rendah</option>
              </select>
              <Input v-model="probTitle" class="h-8 text-xs sm:col-span-2" placeholder="Judul masalah / alergi / alert..." />
              <Button size="sm" variant="outline" class="h-8 gap-1 text-xs" :disabled="!probTitle.trim() || saving" @click="handleAddProblem">
                <Plus class="h-3.5 w-3.5" /> Tambah
              </Button>
            </div>
          </CardContent>
        </Card>

        <!-- 2. Tanda Vital & WSAVA -->
        <Card>
          <CardHeader class="py-3 border-b border-border">
            <CardTitle class="text-sm flex flex-wrap items-center justify-between gap-2">
              <span>Tanda Vital & Skor WSAVA ({{ vitalRef.labelId }})</span>
              <span v-if="previousWeightKg !== null" class="text-xs font-normal text-muted-foreground">
                BB sebelumnya: {{ previousWeightKg }} kg
                <template v-if="computedDeltaWeightPct !== null">
                  (Δ {{ formatDeltaWeightPct(computedDeltaWeightPct) }})
                </template>
              </span>
            </CardTitle>
          </CardHeader>
          <CardContent class="p-4 space-y-3">
            <div v-if="canWriteBranch" class="grid gap-2 grid-cols-2 sm:grid-cols-4 lg:grid-cols-6">
              <div class="space-y-1">
                <label class="text-[11px] text-muted-foreground">BB (kg)</label>
                <Input v-model.number="vWeight" type="number" step="0.05" class="h-8 text-xs" placeholder="3.5" />
              </div>
              <div class="space-y-1">
                <label class="text-[11px] text-muted-foreground">Suhu ({{ vitalRef.temperature_c.min }}–{{ vitalRef.temperature_c.max }}°C)</label>
                <Input v-model.number="vTemp" type="number" step="0.1" class="h-8 text-xs" placeholder="38.5" />
              </div>
              <div class="space-y-1">
                <label class="text-[11px] text-muted-foreground">HR ({{ vitalRef.heart_rate_bpm.min }}–{{ vitalRef.heart_rate_bpm.max }})</label>
                <Input v-model.number="vHr" type="number" class="h-8 text-xs" placeholder="160" />
              </div>
              <div class="space-y-1">
                <label class="text-[11px] text-muted-foreground">RR ({{ vitalRef.respiratory_rate_rpm.min }}–{{ vitalRef.respiratory_rate_rpm.max }})</label>
                <Input v-model.number="vRr" type="number" class="h-8 text-xs" placeholder="30" />
              </div>
              <div class="space-y-1">
                <label class="text-[11px] text-muted-foreground">CRT (dtk)</label>
                <Input v-model.number="vCrt" type="number" step="0.5" class="h-8 text-xs" placeholder="1.5" />
              </div>
              <div class="space-y-1">
                <label class="text-[11px] text-muted-foreground">BCS (1–9)</label>
                <select v-model="vBcs" class="w-full h-8 rounded-md border border-input bg-background px-2 text-xs">
                  <option value="">-</option>
                  <option v-for="n in 9" :key="n" :value="n">{{ n }}/9</option>
                </select>
              </div>
              <div class="space-y-1">
                <label class="text-[11px] text-muted-foreground">MCS</label>
                <select v-model="vMcs" class="w-full h-8 rounded-md border border-input bg-background px-2 text-xs">
                  <option value="">-</option>
                  <option value="normal">Normal</option>
                  <option value="mild_loss">Mild Loss</option>
                  <option value="moderate_loss">Moderate Loss</option>
                  <option value="severe_loss">Severe Loss</option>
                </select>
              </div>
              <div class="space-y-1">
                <label class="text-[11px] text-muted-foreground">Pain Score (0–10)</label>
                <Input v-model.number="vPain" type="number" min="0" max="10" class="h-8 text-xs" placeholder="0" />
              </div>
              <div class="space-y-1">
                <label class="text-[11px] text-muted-foreground">Mentation</label>
                <select v-model="vMentation" class="w-full h-8 rounded-md border border-input bg-background px-2 text-xs">
                  <option value="">-</option>
                  <option value="BAR">BAR</option>
                  <option value="QAR">QAR</option>
                  <option value="depressed">Depressed</option>
                  <option value="obtunded">Obtunded</option>
                </select>
              </div>
              <div class="space-y-1">
                <label class="text-[11px] text-muted-foreground">Mukosa</label>
                <select v-model="vMm" class="w-full h-8 rounded-md border border-input bg-background px-2 text-xs">
                  <option value="">-</option>
                  <option value="pink">Pink</option>
                  <option value="pale">Pale</option>
                  <option value="cyanotic">Cyanotic</option>
                  <option value="icteric">Icteric</option>
                  <option value="hyperemic">Hyperemic</option>
                </select>
              </div>
              <div class="space-y-1">
                <label class="text-[11px] text-muted-foreground">Hidrasi</label>
                <select v-model="vHydr" class="w-full h-8 rounded-md border border-input bg-background px-2 text-xs">
                  <option value="">-</option>
                  <option value="normal">Normal</option>
                  <option value="mild_5pct">Ringan ~5%</option>
                  <option value="moderate_7pct">Sedang ~7%</option>
                  <option value="severe_10pct_plus">Berat &ge;10%</option>
                </select>
              </div>
              <div class="flex items-end">
                <Button size="sm" variant="outline" class="h-8 w-full gap-1 text-xs" :disabled="saving" @click="handleAddVitals">
                  <Plus class="h-3.5 w-3.5" /> Catat Vital
                </Button>
              </div>
            </div>

            <div v-if="vitalsList.length > 0" class="rounded-md border border-border overflow-x-auto">
              <table class="w-full text-xs">
                <thead class="border-b border-border bg-muted/30 text-muted-foreground">
                  <tr>
                    <th class="text-left px-2.5 py-1.5">Waktu</th>
                    <th class="text-right px-2.5 py-1.5">BB (Δ%)</th>
                    <th class="text-right px-2.5 py-1.5">Suhu</th>
                    <th class="text-right px-2.5 py-1.5">HR</th>
                    <th class="text-right px-2.5 py-1.5">RR</th>
                    <th class="text-left px-2.5 py-1.5">BCS / MCS / Nyeri</th>
                    <th class="text-left px-2.5 py-1.5">Status</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="vt in vitalsList" :key="vt.id" class="border-b border-border last:border-0">
                    <td class="px-2.5 py-1.5 whitespace-nowrap text-muted-foreground">{{ new Date(vt.recorded_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) }}</td>
                    <td class="px-2.5 py-1.5 text-right font-mono">{{ vt.weight_kg ?? '-' }} {{ vt.delta_weight_pct !== null ? `(${formatDeltaWeightPct(vt.delta_weight_pct)})` : '' }}</td>
                    <td class="px-2.5 py-1.5 text-right font-mono" :class="getVitalFlagClass(evaluateVitalFlag(visit.pets?.species, 'temperature_c', vt.temperature_c))">{{ vt.temperature_c ?? '-' }}°C</td>
                    <td class="px-2.5 py-1.5 text-right font-mono" :class="getVitalFlagClass(evaluateVitalFlag(visit.pets?.species, 'heart_rate_bpm', vt.heart_rate_bpm))">{{ vt.heart_rate_bpm ?? '-' }}</td>
                    <td class="px-2.5 py-1.5 text-right font-mono" :class="getVitalFlagClass(evaluateVitalFlag(visit.pets?.species, 'respiratory_rate_rpm', vt.respiratory_rate_rpm))">{{ vt.respiratory_rate_rpm ?? '-' }}</td>
                    <td class="px-2.5 py-1.5">{{ getBcsLabel(vt.bcs, locale) }} • {{ getMcsLabel(vt.mcs, locale) }} • {{ getPainScoreLabel(vt.pain_score, locale) }}</td>
                    <td class="px-2.5 py-1.5">{{ [vt.mentation, vt.mucous_membrane, vt.hydration_status].filter(Boolean).join(' / ') || '-' }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        <!-- 3. SOAP & Diagnosis VeNom -->
        <Card>
          <CardHeader class="py-3 border-b border-border flex flex-row items-center justify-between">
            <CardTitle class="text-sm">Catatan SOAP & Diagnosis (VeNom-aligned)</CardTitle>
            <Button v-if="canEditClinical" size="sm" class="h-8 gap-1.5 text-xs" :disabled="saving" @click="handleSaveSoap">
              <Save class="h-3.5 w-3.5" /> Simpan SOAP
            </Button>
          </CardHeader>
          <CardContent class="p-4 space-y-4">
            <div class="grid gap-3 md:grid-cols-3">
              <div class="space-y-1">
                <label class="text-xs font-medium">Dokter Pemeriksa</label>
                <select v-model="sVetId" :disabled="!canEditClinical" class="w-full h-9 rounded-md border border-input bg-background px-2.5 text-xs">
                  <option value="">-- Pilih dokter --</option>
                  <option v-for="v in vets" :key="v.id" :value="v.id">{{ v.name }}</option>
                </select>
              </div>
              <div class="space-y-1">
                <label class="text-xs font-medium">Prognosis</label>
                <select v-model="sPrognosis" :disabled="!canEditClinical" class="w-full h-9 rounded-md border border-input bg-background px-2.5 text-xs">
                  <option value="">-- Belum ditentukan --</option>
                  <option value="good">Baik (Bonam)</option>
                  <option value="guarded">Dubius / Waspada</option>
                  <option value="poor">Buruk (Malam)</option>
                  <option value="grave">Sangat Buruk</option>
                </select>
              </div>
              <div class="space-y-1">
                <label class="text-xs font-medium">Jadwal Kontrol</label>
                <Input v-model="sFollowUpDate" :disabled="!canEditClinical" type="date" class="h-9 text-xs" />
              </div>
            </div>

            <div class="grid gap-3 md:grid-cols-2">
              <div class="space-y-1">
                <label class="text-xs font-semibold">S — Subjective / Anamnesis</label>
                <textarea v-model="sSubjective" :disabled="!canEditClinical" rows="3" class="w-full rounded-md border border-input bg-background p-2.5 text-xs" placeholder="Keluhan utama, durasi, nafsu makan/minum, muntah/diare..." />
              </div>
              <div class="space-y-1">
                <label class="text-xs font-semibold">O — Objective / Temuan Fisik</label>
                <textarea v-model="sObjective" :disabled="!canEditClinical" rows="3" class="w-full rounded-md border border-input bg-background p-2.5 text-xs" placeholder="Ringkasan pemeriksaan fisik..." />
              </div>
            </div>

            <!-- PE Systems compact toggle -->
            <div class="space-y-1.5">
              <p class="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Sistem Organ (PE)</p>
              <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-1.5">
                <div v-for="sys in PE_SYSTEMS_TEMPLATE" :key="sys.key" class="flex items-center justify-between rounded border border-border px-2 py-1 text-[11px]">
                  <span class="truncate">{{ locale === 'en' ? sys.labelEn : sys.labelId }}</span>
                  <div class="flex gap-1">
                    <button
                      type="button"
                      :disabled="!canEditClinical"
                      class="px-1 rounded font-semibold"
                      :class="sPeSystems[sys.key]?.status === 'normal' ? 'bg-emerald-600 text-white' : 'bg-muted text-muted-foreground'"
                      @click="setPeStatus(sys.key, 'normal')"
                    >N</button>
                    <button
                      type="button"
                      :disabled="!canEditClinical"
                      class="px-1 rounded font-semibold"
                      :class="sPeSystems[sys.key]?.status === 'abnormal' ? 'bg-red-600 text-white' : 'bg-muted text-muted-foreground'"
                      @click="setPeStatus(sys.key, 'abnormal')"
                    >A</button>
                  </div>
                </div>
              </div>
            </div>

            <!-- Assessment & VeNom Diagnosis -->
            <div class="space-y-2">
              <label class="text-xs font-semibold">A — Assessment & Diagnosis VeNom</label>
              <div v-if="canEditClinical" class="relative">
                <Input v-model="sDxQuery" class="h-9 text-xs" placeholder="Cari diagnosis VeNom (mis. FLUTD, parvovirus, jamur, ISPA)..." />
                <div v-if="dxSuggestions.length > 0" class="mt-1 rounded-md border border-border bg-background shadow-md divide-y divide-border max-h-48 overflow-y-auto">
                  <button
                    v-for="dx in dxSuggestions"
                    :key="dx.code"
                    type="button"
                    class="w-full text-left px-3 py-1.5 text-xs hover:bg-muted flex justify-between gap-2"
                    @click="pickDiagnosis(dx.code, dx.labelId)"
                  >
                    <span><strong>{{ dx.labelId }}</strong> <span class="text-muted-foreground">({{ dx.label }})</span></span>
                    <span class="font-mono text-[10px] text-muted-foreground">{{ dx.code }}</span>
                  </button>
                </div>
              </div>
              <div class="grid gap-2 sm:grid-cols-3">
                <Input v-model="sDxCode" :disabled="!canEditClinical" class="h-8 text-xs font-mono" placeholder="Kode VeNom (mis. VN-UR-001)" />
                <Input v-model="sDxLabel" :disabled="!canEditClinical" class="h-8 text-xs sm:col-span-2" placeholder="Diagnosis kerja utama..." />
              </div>
              <textarea v-model="sAssessment" :disabled="!canEditClinical" rows="2" class="w-full rounded-md border border-input bg-background p-2.5 text-xs" placeholder="Uraian asesmen klinis..." />
              <div class="flex flex-wrap gap-1.5 items-center">
                <span v-for="(df, idx) in sDifferentials" :key="idx" class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] bg-secondary">
                  DDx: {{ df.label }}
                  <button v-if="canEditClinical" type="button" @click="removeDifferential(idx)"><X class="h-3 w-3" /></button>
                </span>
                <div v-if="canEditClinical" class="flex gap-1">
                  <Input v-model="newDiffLabel" class="h-7 text-[11px] w-44" placeholder="Tambah DDx..." @keyup.enter="addDifferential" />
                  <Button size="sm" variant="outline" class="h-7 text-[11px] px-2" @click="addDifferential">+</Button>
                </div>
              </div>
            </div>

            <div class="grid gap-3 md:grid-cols-2">
              <div class="space-y-1">
                <label class="text-xs font-semibold">P — Plan / Terapi & Diagnostik</label>
                <textarea v-model="sPlan" :disabled="!canEditClinical" rows="3" class="w-full rounded-md border border-input bg-background p-2.5 text-xs" placeholder="Rencana terapi, cairan, rawat jalan/inap..." />
              </div>
              <div class="space-y-1">
                <label class="text-xs font-semibold">Instruksi Perawatan Rumah (Pemilik)</label>
                <textarea v-model="sClientInstr" :disabled="!canEditClinical" rows="3" class="w-full rounded-md border border-input bg-background p-2.5 text-xs" placeholder="Aturan makan, tanda bahaya yang harus dibawa kembali..." />
              </div>
            </div>
          </CardContent>
        </Card>

        <!-- 4. Addendum (Append-Only) -->
        <Card v-if="isLocked || addenda.length > 0">
          <CardHeader class="py-3 border-b border-border">
            <CardTitle class="text-sm">Addendum Medis (Append-Only)</CardTitle>
          </CardHeader>
          <CardContent class="p-4 space-y-3">
            <div v-for="ad in addenda" :key="ad.id" class="rounded-md border border-border p-2.5 text-xs space-y-1 bg-muted/20">
              <div class="flex justify-between text-muted-foreground">
                <span class="font-semibold text-foreground">{{ getAddendumTypeLabel(ad.addendum_type, locale) }}</span>
                <span>{{ new Date(ad.created_at).toLocaleString('id-ID') }}</span>
              </div>
              <p class="whitespace-pre-wrap">{{ ad.content }}</p>
            </div>
            <div v-if="canWriteBranch" class="flex flex-col sm:flex-row gap-2">
              <select v-model="addType" class="h-9 rounded-md border border-input bg-background px-2 text-xs">
                <option value="amendment">Amandemen</option>
                <option value="correction">Koreksi</option>
                <option value="follow_up">Tindak Lanjut</option>
                <option value="lab_result">Hasil Lab</option>
                <option value="client_comm">Komunikasi Klien</option>
              </select>
              <Input v-model="addContent" class="flex-1 h-9 text-xs" placeholder="Tulis catatan addendum (permanen, tidak bisa diedit/hapus)..." />
              <Button size="sm" class="h-9 text-xs" :disabled="saving || !addContent.trim()" @click="handleAddAddendum">Tambah Addendum</Button>
            </div>
          </CardContent>
        </Card>

        <!-- 5. Resep & Obat (Split In-Clinic / Take-Home / External Rx) -->
        <Card>
          <CardHeader class="py-3 border-b border-border">
            <CardTitle class="text-sm">Resep & Pemberian Obat (Stok dipotong saat checkout POS)</CardTitle>
          </CardHeader>
          <CardContent class="p-4 space-y-3">
            <div v-if="canWriteBranch" class="space-y-2 rounded-md border border-border p-3 bg-muted/20">
              <div class="grid gap-2 sm:grid-cols-4">
                <select v-model="rxMode" class="h-8 rounded-md border border-input bg-background px-2 text-xs">
                  <option value="in_clinic">Diberikan di Klinik</option>
                  <option value="take_home">Resep Pulang</option>
                  <option value="external_rx">Resep Luar (Non-Stok)</option>
                </select>
                <select v-if="rxMode !== 'external_rx'" v-model="rxMedicineId" class="h-8 rounded-md border border-input bg-background px-2 text-xs sm:col-span-2" @change="onPickMedicine">
                  <option value="">-- Pilih obat klinik --</option>
                  <option v-for="m in medicines" :key="m.id" :value="m.id">
                    {{ m.name }} (Stok: {{ m.current_stock }} {{ m.base_unit }})
                  </option>
                </select>
                <Input v-model="rxDrugName" class="h-8 text-xs" :class="rxMode === 'external_rx' ? 'sm:col-span-3' : ''" placeholder="Nama obat / racikan..." />
              </div>
              <div class="grid gap-2 grid-cols-2 sm:grid-cols-6">
                <Input v-model.number="rxDoseVal" type="number" step="0.01" class="h-8 text-xs" placeholder="Dosis" />
                <Input v-model="rxDoseUnit" class="h-8 text-xs" placeholder="Unit (ml/mg)" />
                <select v-model="rxFreq" class="h-8 rounded-md border border-input bg-background px-2 text-xs">
                  <option v-for="f in FREQUENCY_PRESETS" :key="f" :value="f">{{ f }}</option>
                </select>
                <select v-model="rxRoute" class="h-8 rounded-md border border-input bg-background px-2 text-xs">
                  <option v-for="r in ROUTE_PRESETS" :key="r" :value="r">{{ r }}</option>
                </select>
                <Input v-model.number="rxDays" type="number" class="h-8 text-xs" placeholder="Hari" />
                <Input v-model.number="rxQty" type="number" step="0.01" class="h-8 text-xs" placeholder="Total Qty" />
              </div>
              <div class="grid gap-2 sm:grid-cols-4 items-center">
                <Input v-model="rxSig" class="h-8 text-xs sm:col-span-2" placeholder="Aturan pakai / label etiket..." />
                <Input v-if="rxMode !== 'external_rx'" v-model.number="rxPrice" type="number" class="h-8 text-xs" placeholder="Harga/unit" />
                <Button size="sm" class="h-8 text-xs gap-1" :disabled="saving || !rxDrugName.trim()" @click="handleAddRx">
                  <Plus class="h-3.5 w-3.5" /> Tambah Resep
                </Button>
              </div>
            </div>

            <div v-if="prescriptions.length > 0" class="rounded-md border border-border overflow-x-auto">
              <table class="w-full text-xs">
                <thead class="border-b border-border bg-muted/30 text-muted-foreground">
                  <tr>
                    <th class="text-left px-3 py-2">Obat</th>
                    <th class="text-left px-3 py-2">Mode</th>
                    <th class="text-left px-3 py-2">Aturan Pakai</th>
                    <th class="text-right px-3 py-2">Qty / Harga</th>
                    <th class="text-right px-3 py-2">Etiket / Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="rx in prescriptions" :key="rx.id" class="border-b border-border last:border-0">
                    <td class="px-3 py-2 font-medium">{{ rx.drug_name }}</td>
                    <td class="px-3 py-2">{{ getDispenseModeLabel(rx.dispense_mode, locale) }}</td>
                    <td class="px-3 py-2 text-muted-foreground">
                      {{ rx.sig_label || formatPrescriptionDoseText(rx.dose_value, rx.dose_unit, rx.frequency, rx.route, rx.duration_days) || '-' }}
                    </td>
                    <td class="px-3 py-2 text-right font-mono">
                      {{ rx.total_qty }} {{ rx.qty_unit || '' }}
                      <div v-if="rx.dispense_mode !== 'external_rx'" class="text-[11px] text-muted-foreground">{{ formatIDR(rx.total_qty * rx.unit_price) }}</div>
                    </td>
                    <td class="px-3 py-2 text-right whitespace-nowrap">
                      <div class="inline-flex gap-1">
                        <Button variant="ghost" size="icon" class="h-7 w-7" title="Salin Etiket" @click="copyText(buildLabelText(rx), 'Etiket obat')">
                          <Copy class="h-3.5 w-3.5" />
                        </Button>
                        <Button variant="ghost" size="icon" class="h-7 w-7" title="Cetak Etiket" @click="printPlainText('Etiket Obat', buildLabelText(rx))">
                          <Printer class="h-3.5 w-3.5" />
                        </Button>
                        <Button v-if="canWriteBranch" variant="ghost" size="icon" class="h-7 w-7 text-destructive" @click="deletePrescription(rx.id)">
                          <Trash2 class="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        <!-- 6. Tindakan / Billables & Kirim ke Kasir POS -->
        <Card>
          <CardHeader class="py-3 border-b border-border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <CardTitle class="text-sm">Tindakan / Layanan & Tagihan Kasir POS</CardTitle>
            <div v-if="linkedInvoice" class="flex items-center gap-2 text-xs">
              <span class="px-2 py-0.5 rounded-full bg-secondary font-medium uppercase">Invoice: {{ linkedInvoice.status }}</span>
              <span class="font-semibold">{{ formatIDR(linkedInvoice.total_amount) }}</span>
              <Button variant="outline" size="sm" class="h-7 text-[11px] gap-1" @click="router.push(`/billing/pos?invoice_id=${linkedInvoice.id}`)">
                <ExternalLink class="h-3 w-3" /> Buka di POS
              </Button>
            </div>
          </CardHeader>
          <CardContent class="p-4 space-y-3">
            <div v-if="canWriteBranch" class="grid gap-2 sm:grid-cols-6">
              <select v-model="itType" class="h-8 rounded-md border border-input bg-background px-2 text-xs">
                <option value="service">Layanan</option>
                <option value="medicine">Obat</option>
                <option value="retail">Retail</option>
              </select>
              <select v-if="itType === 'service'" v-model="itRefId" class="h-8 rounded-md border border-input bg-background px-2 text-xs sm:col-span-2" @change="onPickService">
                <option value="">-- Pilih layanan --</option>
                <option v-for="sv in services" :key="sv.id" :value="sv.id">{{ sv.name }} ({{ formatIDR(sv.price) }})</option>
              </select>
              <Input v-model="itDesc" class="h-8 text-xs" :class="itType === 'service' ? '' : 'sm:col-span-3'" placeholder="Deskripsi tindakan..." />
              <Input v-model.number="itQty" type="number" step="0.5" class="h-8 text-xs" placeholder="Qty" />
              <Input v-model.number="itPrice" type="number" class="h-8 text-xs" placeholder="Harga" />
              <Button size="sm" variant="outline" class="h-8 text-xs gap-1 sm:col-span-6 md:col-span-1" :disabled="saving || !itDesc.trim()" @click="handleAddItem">
                <Plus class="h-3.5 w-3.5" /> Tambah
              </Button>
            </div>

            <div v-if="items.length > 0" class="rounded-md border border-border overflow-x-auto">
              <table class="w-full text-xs">
                <thead class="border-b border-border bg-muted/30 text-muted-foreground">
                  <tr>
                    <th class="text-left px-3 py-2">Tindakan / Item</th>
                    <th class="text-left px-3 py-2">Jenis</th>
                    <th class="text-right px-3 py-2">Qty</th>
                    <th class="text-right px-3 py-2">Subtotal</th>
                    <th class="px-3 py-2"></th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="it in items" :key="it.id" class="border-b border-border last:border-0">
                    <td class="px-3 py-2 font-medium">{{ it.description }}</td>
                    <td class="px-3 py-2 capitalize">{{ it.item_type }}</td>
                    <td class="px-3 py-2 text-right font-mono">{{ it.qty }}</td>
                    <td class="px-3 py-2 text-right font-mono">{{ formatIDR(it.qty * it.unit_price) }}</td>
                    <td class="px-3 py-2 text-right">
                      <Button v-if="canWriteBranch" variant="ghost" size="icon" class="h-7 w-7 text-destructive" @click="deleteVisitItem(it.id)">
                        <Trash2 class="h-3.5 w-3.5" />
                      </Button>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-border">
              <div class="text-sm">
                <span class="text-muted-foreground">Estimasi Tagihan ({{ billableCount }} item): </span>
                <span class="font-bold">{{ formatIDR(billableTotal) }}</span>
              </div>
              <Button
                v-if="canWriteBranch"
                :disabled="sendingBilling || billableCount === 0"
                class="gap-1.5"
                @click="handleSendToBilling"
              >
                <Send class="h-4 w-4" />
                <span>{{ sendingBilling ? 'Mengirim...' : linkedInvoice?.status === 'draft' ? 'Perbarui Draft Kasir POS' : 'Kirim ke Kasir POS' }}</span>
              </Button>
            </div>
          </CardContent>
        </Card>
      </template>
    </template>
  </div>
</template>
