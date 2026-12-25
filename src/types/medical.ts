export type QueueCategory = 'clinic' | 'grooming' | 'hotel'
export type QueueStatus = 'menunggu' | 'diproses' | 'selesai' | 'batal'
export type TriageLevel = 'emergency' | 'urgent' | 'standard' | 'elective'

export type MedicalVisitType =
  | 'outpatient'
  | 'inpatient'
  | 'vaccine'
  | 'surgery'
  | 'control'
  | 'emergency'
  | 'grooming_check'

export type MedicalVisitStatus = 'aktif' | 'selesai' | 'dirawat' | 'batal'

export type MucousMembraneStatus =
  | 'pink'
  | 'pale'
  | 'cyanotic'
  | 'icteric'
  | 'hyperemic'
  | 'tacky'
  | 'other'

export type HydrationStatus =
  | 'normal'
  | 'mild_5pct'
  | 'moderate_7pct'
  | 'severe_10pct_plus'

export type WsavaBcsScore = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9
export type WsavaMcsStatus = 'normal' | 'mild_loss' | 'moderate_loss' | 'severe_loss'

export type MentationStatus =
  | 'BAR'
  | 'QAR'
  | 'depressed'
  | 'obtunded'
  | 'stuporous'
  | 'comatose'
  | 'excited'

export type PrognosisStatus = 'good' | 'guarded' | 'poor' | 'grave' | 'unknown'

export type ProblemType =
  | 'problem'
  | 'allergy'
  | 'alert'
  | 'chronic'
  | 'surgical_history'

export type ProblemSeverity = 'info' | 'low' | 'moderate' | 'high' | 'critical'
export type ProblemStatus = 'active' | 'chronic' | 'resolved' | 'inactive'

export type AddendumType =
  | 'amendment'
  | 'correction'
  | 'clarification'
  | 'follow_up'
  | 'lab_result'
  | 'client_comm'

export type VisitBillableItemType = 'service' | 'medicine' | 'retail'
export type PrescriptionDispenseMode = 'in_clinic' | 'take_home' | 'external_rx'

export type ConsentType =
  | 'treatment'
  | 'surgery'
  | 'anesthesia'
  | 'hospitalization'
  | 'euthanasia'
  | 'declined_care'
  | 'other'

export type ConsentStatus = 'menunggu' | 'disetujui' | 'ditolak'

export type VisitAttachmentType =
  | 'photo'
  | 'xray'
  | 'ultrasound'
  | 'lab_report'
  | 'ecg'
  | 'document'
  | 'other'

export type SpeciesGroup = 'cat' | 'dog' | 'rabbit' | 'exotic' | 'other'

export type VitalFlagStatus = 'low' | 'normal' | 'high' | 'unknown'

export interface VitalRange {
  min: number
  max: number
  unit: string
}

export interface SpeciesVitalReference {
  speciesGroup: SpeciesGroup
  labelId: string
  labelEn: string
  temperature_c: VitalRange
  heart_rate_bpm: VitalRange
  respiratory_rate_rpm: VitalRange
  crt_sec: VitalRange
}

export interface MedicalOwnerSummary {
  id: string
  branch_id: string
  name: string
  phone_wa: string | null
  address?: string | null
  customer_group?: string | null
  notes?: string | null
}

export interface MedicalPetSignalment {
  id: string
  owner_id: string
  branch_id: string
  name: string
  species: string
  breed: string | null
  gender: string | null
  color: string | null
  age: string | null
  dob: string | null
  is_neutered: boolean | null
  microchip_no: string | null
  last_weight_kg: number | null
  allergies: string | null
  behavior_flags: string[]
  blood_type: string | null
  deceased_at: string | null
  photo_url: string | null
  created_at: string
  owners?: MedicalOwnerSummary | null
}

export interface ClinicQueueRow {
  id: string
  pet_id: string
  branch_id: string
  category: QueueCategory
  queue_number: number
  complaint: string | null
  status: QueueStatus
  queue_date: string
  triage_level: TriageLevel
  priority_score: number
  assigned_vet_id: string | null
  arrival_at: string
  triage_notes: string | null
  started_at: string | null
  completed_at: string | null
  created_at: string
  pets?: MedicalPetSignalment | null
}

export interface MedicalVisitRow {
  id: string
  pet_id: string
  queue_id: string | null
  branch_id: string
  visit_number: string | null
  visit_type: string
  weight_kg: number | null
  diagnosis: string | null
  status: string
  follow_up_date: string | null
  check_in_at: string
  check_out_at: string | null
  created_by: string | null
  vet_staff_id: string | null
  chief_complaint: string | null
  triage_level: TriageLevel
  is_locked: boolean
  locked_at: string | null
  locked_by: string | null
  discharge_notes: string | null
  declined_care_notes: string | null
  soap_summary_cached: string | null
  updated_at: string
  pets?: MedicalPetSignalment | null
}

export interface PetProblemRow {
  id: string
  pet_id: string
  visit_id: string | null
  branch_id: string
  problem_type: ProblemType
  code: string | null
  title: string
  category: string | null
  severity: ProblemSeverity
  status: ProblemStatus
  onset_date: string | null
  resolved_date: string | null
  notes: string | null
  noted_by: string | null
  created_at: string
  updated_at: string
}

export interface VisitVitalsRow {
  id: string
  visit_id: string
  branch_id: string
  recorded_at: string
  recorded_by: string | null
  temperature_c: number | null
  heart_rate_bpm: number | null
  respiratory_rate_rpm: number | null
  crt_sec: number | null
  mucous_membrane: MucousMembraneStatus | null
  hydration_status: HydrationStatus | null
  spo2_pct: number | null
  bp_systolic: number | null
  bp_diastolic: number | null
  weight_kg: number | null
  prev_weight_kg: number | null
  delta_weight_pct: number | null
  bcs: WsavaBcsScore | null
  mcs: WsavaMcsStatus | null
  pain_score: number | null
  mentation: MentationStatus | null
  notes: string | null
  created_at: string
}

export interface PeSystemFinding {
  status: 'normal' | 'abnormal' | 'not_examined'
  notes?: string
}

export interface PeSystemsMap {
  general?: PeSystemFinding
  eyes?: PeSystemFinding
  ears?: PeSystemFinding
  oral?: PeSystemFinding
  skin?: PeSystemFinding
  cardiovascular?: PeSystemFinding
  respiratory?: PeSystemFinding
  abdomen?: PeSystemFinding
  urogenital?: PeSystemFinding
  neurologic?: PeSystemFinding
  musculoskeletal?: PeSystemFinding
  lymph_nodes?: PeSystemFinding
  [key: string]: PeSystemFinding | undefined
}

export interface DiagnosisSeedItem {
  code: string
  label: string
  labelId: string
  category: string
  species?: SpeciesGroup[]
}

export interface DifferentialItem {
  code?: string | null
  label: string
  likelihood?: 'rule_in' | 'possible' | 'rule_out'
  notes?: string | null
}

export interface VisitSoapRow {
  id: string
  visit_id: string
  branch_id: string
  subjective: string | null
  history_notes: string | null
  objective: string | null
  pe_systems: PeSystemsMap
  assessment: string | null
  diagnosis_code: string | null
  diagnosis_label: string | null
  differentials: DifferentialItem[]
  plan: string | null
  diagnostics_plan: string | null
  client_instructions: string | null
  prognosis: PrognosisStatus | null
  follow_up_date: string | null
  follow_up_notes: string | null
  vet_staff_id: string | null
  is_locked: boolean
  locked_at: string | null
  locked_by: string | null
  created_at: string
  updated_at: string
}

export interface VisitAddendumRow {
  id: string
  visit_id: string
  soap_id: string | null
  branch_id: string
  addendum_type: AddendumType
  content: string
  author_staff_id: string | null
  created_at: string
}

export interface VisitItemRow {
  id: string
  visit_id: string
  branch_id: string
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
  notes: string | null
  created_at: string
  updated_at: string
}

export interface VisitPrescriptionRow {
  id: string
  visit_id: string
  branch_id: string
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
  prescribed_by: string | null
  is_billable: boolean
  is_declined: boolean
  decline_reason: string | null
  created_at: string
  updated_at: string
}

export interface InformedConsentRow {
  id: string
  visit_id: string
  pet_id: string | null
  branch_id: string
  unique_token: string
  consent_type: ConsentType
  procedure_type: string
  risk_statement: string
  signature_url: string | null
  signer_name: string | null
  signer_phone: string | null
  witness_staff_id: string | null
  status: ConsentStatus
  notes: string | null
  signed_at: string | null
  created_at: string
  updated_at: string
}

export interface PetVaccinationRow {
  id: string
  pet_id: string
  visit_id: string | null
  branch_id: string
  vaccine_name: string
  vaccine_type: string | null
  manufacturer: string | null
  batch_lot_no: string | null
  expiry_date: string | null
  administered_at: string
  next_due_date: string | null
  route: string | null
  injection_site: string | null
  dose_ml: number | null
  administered_by: string | null
  notes: string | null
  created_at: string
}

export interface VisitAttachmentRow {
  id: string
  visit_id: string
  pet_id: string | null
  branch_id: string
  attachment_type: VisitAttachmentType
  title: string | null
  file_url: string
  storage_path: string | null
  mime_type: string | null
  file_size_bytes: number | null
  notes: string | null
  uploaded_by: string | null
  created_at: string
}

export interface LinkedInvoiceSummary {
  id: string
  branch_id: string
  visit_id: string | null
  status: 'draft' | 'unpaid' | 'partial' | 'paid' | 'void'
  total_amount: number
  paid_amount: number | null
  balance_due: number | null
  payment_method: string | null
  paid_at: string | null
  created_at: string
}

export interface SendVisitToBillingResult {
  invoice_id: string
  action: 'created' | 'updated'
  total_amount: number
  item_count: number
}

export interface PrescriptionLabelData {
  clinicName: string
  branchName: string
  ownerName: string
  petName: string
  species: string
  dateText: string
  vetName?: string | null
  drugName: string
  dispenseMode: PrescriptionDispenseMode
  isCompounded?: boolean
  compoundNotes?: string | null
  doseText?: string
  frequency?: string | null
  durationDays?: number | null
  route?: string | null
  totalQtyText: string
  sigLabel?: string | null
}

export interface VisitResumeData {
  clinicName: string
  branchName: string
  visitNumber?: string | null
  visitDate: string
  ownerName: string
  ownerPhone?: string | null
  petName: string
  species: string
  breed?: string | null
  ageText?: string | null
  gender?: string | null
  vetName?: string | null
  weightKg?: number | null
  deltaWeightPct?: number | null
  temperatureC?: number | null
  heartRateBpm?: number | null
  respiratoryRateRpm?: number | null
  bcs?: number | null
  mcs?: WsavaMcsStatus | null
  chiefComplaint?: string | null
  diagnosisLabel?: string | null
  diagnosisCode?: string | null
  assessment?: string | null
  plan?: string | null
  clientInstructions?: string | null
  prognosis?: PrognosisStatus | null
  followUpDate?: string | null
  prescriptions: VisitPrescriptionRow[]
  declinedItems?: string[]
}
