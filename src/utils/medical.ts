import type { Locale } from '@/composables/useI18n'
import type {
  AddendumType,
  ConsentStatus,
  ConsentType,
  DiagnosisSeedItem,
  MedicalVisitStatus,
  MedicalVisitType,
  PrescriptionDispenseMode,
  PrescriptionLabelData,
  PrognosisStatus,
  QueueStatus,
  SpeciesGroup,
  SpeciesVitalReference,
  TriageLevel,
  VisitResumeData,
  VitalFlagStatus,
  WsavaMcsStatus,
} from '@/types/medical'

// ------------------------------------------------------------
// Species Detection & Vital Reference Ranges
// ------------------------------------------------------------

export const SPECIES_VITAL_RANGES: Record<SpeciesGroup, SpeciesVitalReference> = {
  cat: {
    speciesGroup: 'cat',
    labelId: 'Kucing',
    labelEn: 'Feline',
    temperature_c: { min: 38.0, max: 39.2, unit: '°C' },
    heart_rate_bpm: { min: 140, max: 220, unit: 'bpm' },
    respiratory_rate_rpm: { min: 20, max: 42, unit: 'rpm' },
    crt_sec: { min: 1, max: 2, unit: 's' },
  },
  dog: {
    speciesGroup: 'dog',
    labelId: 'Anjing',
    labelEn: 'Canine',
    temperature_c: { min: 37.5, max: 39.2, unit: '°C' },
    heart_rate_bpm: { min: 60, max: 160, unit: 'bpm' },
    respiratory_rate_rpm: { min: 15, max: 35, unit: 'rpm' },
    crt_sec: { min: 1, max: 2, unit: 's' },
  },
  rabbit: {
    speciesGroup: 'rabbit',
    labelId: 'Kelinci',
    labelEn: 'Rabbit',
    temperature_c: { min: 38.5, max: 40.0, unit: '°C' },
    heart_rate_bpm: { min: 180, max: 250, unit: 'bpm' },
    respiratory_rate_rpm: { min: 30, max: 60, unit: 'rpm' },
    crt_sec: { min: 1, max: 2, unit: 's' },
  },
  exotic: {
    speciesGroup: 'exotic',
    labelId: 'Eksotik',
    labelEn: 'Exotic',
    temperature_c: { min: 37.0, max: 39.8, unit: '°C' },
    heart_rate_bpm: { min: 150, max: 350, unit: 'bpm' },
    respiratory_rate_rpm: { min: 30, max: 90, unit: 'rpm' },
    crt_sec: { min: 1, max: 2, unit: 's' },
  },
  other: {
    speciesGroup: 'other',
    labelId: 'Lainnya',
    labelEn: 'Other',
    temperature_c: { min: 37.5, max: 39.5, unit: '°C' },
    heart_rate_bpm: { min: 60, max: 220, unit: 'bpm' },
    respiratory_rate_rpm: { min: 15, max: 45, unit: 'rpm' },
    crt_sec: { min: 1, max: 2, unit: 's' },
  },
}

export function resolveSpeciesGroup(species?: string | null): SpeciesGroup {
  const s = (species ?? '').trim().toLowerCase()
  if (!s) return 'other'
  if (s.includes('kucing') || s.includes('cat') || s.includes('felin')) return 'cat'
  if (s.includes('anjing') || s.includes('dog') || s.includes('canin')) return 'dog'
  if (s.includes('kelinci') || s.includes('rabbit') || s.includes('lagom')) return 'rabbit'
  if (
    s.includes('sugar') ||
    s.includes('hamster') ||
    s.includes('guinea') ||
    s.includes('marmut') ||
    s.includes('burung') ||
    s.includes('bird') ||
    s.includes('avian') ||
    s.includes('reptil') ||
    s.includes('iguana') ||
    s.includes('kura') ||
    s.includes('turtle') ||
    s.includes('landak') ||
    s.includes('hedgehog') ||
    s.includes('ferret') ||
    s.includes('eksotik') ||
    s.includes('exotic')
  ) {
    return 'exotic'
  }
  return 'other'
}

export function getVitalReference(species?: string | null): SpeciesVitalReference {
  return SPECIES_VITAL_RANGES[resolveSpeciesGroup(species)]
}

export type EvaluableVitalField =
  | 'temperature_c'
  | 'heart_rate_bpm'
  | 'respiratory_rate_rpm'
  | 'crt_sec'

export function evaluateVitalFlag(
  species: string | null | undefined,
  field: EvaluableVitalField,
  value: number | null | undefined
): VitalFlagStatus {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return 'unknown'
  }
  const ref = getVitalReference(species)[field]
  const num = Number(value)
  if (num < ref.min) return 'low'
  if (num > ref.max) return 'high'
  return 'normal'
}

export function getVitalFlagClass(flag: VitalFlagStatus): string {
  if (flag === 'high') return 'text-red-600 dark:text-red-400 font-semibold'
  if (flag === 'low') return 'text-amber-600 dark:text-amber-400 font-semibold'
  if (flag === 'normal') return 'text-emerald-600 dark:text-emerald-400'
  return 'text-muted-foreground'
}

// ------------------------------------------------------------
// Weight & Age Helpers
// ------------------------------------------------------------

/**
 * Menghitung persentase perubahan berat badan dibanding kunjungan sebelumnya.
 * Mengembalikan null bila berat saat ini atau berat sebelumnya tidak valid (> 0).
 */
export function calculateDeltaWeightPct(
  currentWeightKg: number | null | undefined,
  previousWeightKg: number | null | undefined
): number | null {
  const curr = Number(currentWeightKg)
  const prev = Number(previousWeightKg)
  if (
    currentWeightKg === null ||
    currentWeightKg === undefined ||
    previousWeightKg === null ||
    previousWeightKg === undefined ||
    !Number.isFinite(curr) ||
    !Number.isFinite(prev) ||
    curr <= 0 ||
    prev <= 0
  ) {
    return null
  }
  return Number((((curr - prev) / prev) * 100).toFixed(2))
}

export function formatDeltaWeightPct(deltaPct: number | null | undefined): string {
  if (deltaPct === null || deltaPct === undefined || !Number.isFinite(Number(deltaPct))) {
    return '-'
  }
  const n = Number(deltaPct)
  const sign = n > 0 ? '+' : ''
  return `${sign}${n.toFixed(1)}%`
}

/**
 * Format umur pasien dari tanggal lahir (dob ISO date YYYY-MM-DD).
 * Fallback otomatis ke kolom teks legacy `age` bila `dob` kosong atau tidak valid.
 */
export function formatPetAge(
  dob?: string | null,
  legacyAge?: string | null,
  locale: Locale = 'id',
  nowDate: Date = new Date()
): string {
  if (dob) {
    const birth = new Date(`${dob.slice(0, 10)}T00:00:00`)
    if (!Number.isNaN(birth.getTime()) && birth <= nowDate) {
      let years = nowDate.getFullYear() - birth.getFullYear()
      let months = nowDate.getMonth() - birth.getMonth()
      let days = nowDate.getDate() - birth.getDate()

      if (days < 0) {
        months -= 1
        const prevMonthEnd = new Date(nowDate.getFullYear(), nowDate.getMonth(), 0)
        days += prevMonthEnd.getDate()
      }
      if (months < 0) {
        years -= 1
        months += 12
      }

      if (years > 0) {
        if (months > 0) {
          return locale === 'en' ? `${years}y ${months}m` : `${years} thn ${months} bln`
        }
        return locale === 'en' ? `${years}y` : `${years} thn`
      }
      if (months > 0) {
        return locale === 'en' ? `${months}m ${days > 0 ? `${days}d` : ''}`.trim() : `${months} bln${days > 0 ? ` ${days} hr` : ''}`
      }
      const totalDays = Math.max(0, days)
      if (totalDays >= 14) {
        const weeks = Math.floor(totalDays / 7)
        return locale === 'en' ? `${weeks}w` : `${weeks} mgg`
      }
      return locale === 'en' ? `${totalDays}d` : `${totalDays} hr`
    }
  }

  const fallback = (legacyAge ?? '').trim()
  return fallback || (locale === 'en' ? 'Unknown' : 'Tidak diketahui')
}

// ------------------------------------------------------------
// Labels & Badge Classes (ID / EN)
// ------------------------------------------------------------

export function getTriageLabel(level: TriageLevel | string, locale: Locale = 'id'): string {
  const map: Record<TriageLevel, { id: string; en: string }> = {
    emergency: { id: 'Darurat', en: 'Emergency' },
    urgent: { id: 'Mendesak', en: 'Urgent' },
    standard: { id: 'Standar', en: 'Standard' },
    elective: { id: 'Terjadwal', en: 'Elective' },
  }
  return map[level as TriageLevel]?.[locale] ?? String(level)
}

export function getTriageBadgeClass(level: TriageLevel | string): string {
  switch (level) {
    case 'emergency':
      return 'bg-red-100 text-red-800 border-red-200 dark:bg-red-950/60 dark:text-red-300 dark:border-red-900'
    case 'urgent':
      return 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-900'
    case 'elective':
      return 'bg-sky-100 text-sky-800 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-900'
    default:
      return 'bg-muted text-foreground border-border'
  }
}

export function getQueueStatusLabel(status: QueueStatus | string, locale: Locale = 'id'): string {
  const map: Record<QueueStatus, { id: string; en: string }> = {
    menunggu: { id: 'Menunggu', en: 'Waiting' },
    diproses: { id: 'Diperiksa', en: 'In Progress' },
    selesai: { id: 'Selesai', en: 'Completed' },
    batal: { id: 'Batal', en: 'Cancelled' },
  }
  return map[status as QueueStatus]?.[locale] ?? String(status)
}

export function getQueueStatusBadgeClass(status: QueueStatus | string): string {
  switch (status) {
    case 'diproses':
      return 'bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-900'
    case 'selesai':
      return 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-900'
    case 'batal':
      return 'bg-zinc-200 text-zinc-700 border-zinc-300 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700'
    default:
      return 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-900'
  }
}

export function getVisitStatusLabel(status: MedicalVisitStatus | string, locale: Locale = 'id'): string {
  const map: Record<MedicalVisitStatus, { id: string; en: string }> = {
    aktif: { id: 'Aktif', en: 'Active' },
    dirawat: { id: 'Rawat Inap', en: 'Hospitalized' },
    selesai: { id: 'Selesai', en: 'Completed' },
    batal: { id: 'Batal', en: 'Cancelled' },
  }
  return map[status as MedicalVisitStatus]?.[locale] ?? String(status)
}

export function getVisitTypeLabel(type: MedicalVisitType | string, locale: Locale = 'id'): string {
  const map: Record<string, { id: string; en: string }> = {
    outpatient: { id: 'Rawat Jalan', en: 'Outpatient' },
    inpatient: { id: 'Rawat Inap', en: 'Inpatient' },
    vaccine: { id: 'Vaksinasi', en: 'Vaccination' },
    surgery: { id: 'Bedah', en: 'Surgery' },
    control: { id: 'Kontrol', en: 'Follow-Up' },
    emergency: { id: 'Gawat Darurat', en: 'Emergency' },
    grooming_check: { id: 'Cek Kesehatan Grooming', en: 'Grooming Health Check' },
  }
  return map[type]?.[locale] ?? String(type)
}

export function getDispenseModeLabel(mode: PrescriptionDispenseMode | string, locale: Locale = 'id'): string {
  const map: Record<PrescriptionDispenseMode, { id: string; en: string }> = {
    in_clinic: { id: 'Diberikan di Klinik', en: 'In-Clinic' },
    take_home: { id: 'Resep Pulang', en: 'Take-Home' },
    external_rx: { id: 'Resep Luar', en: 'External Rx' },
  }
  return map[mode as PrescriptionDispenseMode]?.[locale] ?? String(mode)
}

export function getPrognosisLabel(prognosis: PrognosisStatus | string | null | undefined, locale: Locale = 'id'): string {
  if (!prognosis) return '-'
  const map: Record<PrognosisStatus, { id: string; en: string }> = {
    good: { id: 'Baik (Bonam)', en: 'Good' },
    guarded: { id: 'Dubius / Waspada', en: 'Guarded' },
    poor: { id: 'Buruk (Malam)', en: 'Poor' },
    grave: { id: 'Sangat Buruk (Grave)', en: 'Grave' },
    unknown: { id: 'Belum Ditentukan', en: 'Unknown' },
  }
  return map[prognosis as PrognosisStatus]?.[locale] ?? String(prognosis)
}

export function getBcsLabel(score: number | null | undefined, locale: Locale = 'id'): string {
  if (!score) return '-'
  if (score <= 3) return locale === 'en' ? `${score}/9 (Underweight)` : `${score}/9 (Kurus)`
  if (score <= 5) return locale === 'en' ? `${score}/9 (Ideal)` : `${score}/9 (Ideal)`
  if (score <= 7) return locale === 'en' ? `${score}/9 (Overweight)` : `${score}/9 (Gemuk)`
  return locale === 'en' ? `${score}/9 (Obese)` : `${score}/9 (Obesitas)`
}

export function getMcsLabel(mcs: WsavaMcsStatus | string | null | undefined, locale: Locale = 'id'): string {
  if (!mcs) return '-'
  const map: Record<WsavaMcsStatus, { id: string; en: string }> = {
    normal: { id: 'Normal', en: 'Normal' },
    mild_loss: { id: 'Kehilangan Ringan', en: 'Mild Muscle Loss' },
    moderate_loss: { id: 'Kehilangan Sedang', en: 'Moderate Muscle Loss' },
    severe_loss: { id: 'Kehilangan Berat', en: 'Severe Muscle Loss' },
  }
  return map[mcs as WsavaMcsStatus]?.[locale] ?? String(mcs)
}

export function getPainScoreLabel(score: number | null | undefined, locale: Locale = 'id'): string {
  if (score === null || score === undefined) return '-'
  if (score === 0) return locale === 'en' ? '0 (No pain)' : '0 (Tidak nyeri)'
  if (score <= 2) return locale === 'en' ? `${score} (Mild)` : `${score} (Ringan)`
  if (score <= 4) return locale === 'en' ? `${score} (Moderate)` : `${score} (Sedang)`
  return locale === 'en' ? `${score} (Severe)` : `${score} (Berat)`
}

export function getAddendumTypeLabel(type: AddendumType | string, locale: Locale = 'id'): string {
  const map: Record<AddendumType, { id: string; en: string }> = {
    amendment: { id: 'Amandemen', en: 'Amendment' },
    correction: { id: 'Koreksi', en: 'Correction' },
    clarification: { id: 'Klarifikasi', en: 'Clarification' },
    follow_up: { id: 'Tindak Lanjut', en: 'Follow-Up' },
    lab_result: { id: 'Hasil Lab', en: 'Lab Result' },
    client_comm: { id: 'Komunikasi Klien', en: 'Client Communication' },
  }
  return map[type as AddendumType]?.[locale] ?? String(type)
}

export function getConsentTypeLabel(type: ConsentType | string, locale: Locale = 'id'): string {
  const map: Record<ConsentType, { id: string; en: string }> = {
    treatment: { id: 'Tindakan / Terapi', en: 'Treatment' },
    surgery: { id: 'Operasi / Bedah', en: 'Surgery' },
    anesthesia: { id: 'Anestesi', en: 'Anesthesia' },
    hospitalization: { id: 'Rawat Inap', en: 'Hospitalization' },
    euthanasia: { id: 'Eutanasia', en: 'Euthanasia' },
    declined_care: { id: 'Penolakan Tindakan', en: 'Declined Care' },
    other: { id: 'Lainnya', en: 'Other' },
  }
  return map[type as ConsentType]?.[locale] ?? String(type)
}

export function getConsentStatusLabel(status: ConsentStatus | string, locale: Locale = 'id'): string {
  const map: Record<ConsentStatus, { id: string; en: string }> = {
    menunggu: { id: 'Menunggu TTD', en: 'Pending' },
    disetujui: { id: 'Disetujui', en: 'Approved' },
    ditolak: { id: 'Ditolak', en: 'Declined' },
  }
  return map[status as ConsentStatus]?.[locale] ?? String(status)
}

// ------------------------------------------------------------
// Constants & Templates
// ------------------------------------------------------------

export const PE_SYSTEMS_TEMPLATE = [
  { key: 'general', labelId: 'Keadaan Umum', labelEn: 'General Appearance' },
  { key: 'eyes', labelId: 'Mata', labelEn: 'Eyes' },
  { key: 'ears', labelId: 'Telinga', labelEn: 'Ears' },
  { key: 'oral', labelId: 'Mulut & Gigi', labelEn: 'Oral / Dental' },
  { key: 'skin', labelId: 'Kulit & Bulu', labelEn: 'Integument / Coat' },
  { key: 'cardiovascular', labelId: 'Kardiovaskular', labelEn: 'Cardiovascular' },
  { key: 'respiratory', labelId: 'Respirasi', labelEn: 'Respiratory' },
  { key: 'abdomen', labelId: 'Abdomen / GI', labelEn: 'Abdomen / GI' },
  { key: 'urogenital', labelId: 'Urogenital', labelEn: 'Urogenital' },
  { key: 'neurologic', labelId: 'Neurologi', labelEn: 'Neurologic' },
  { key: 'musculoskeletal', labelId: 'Muskuloskeletal', labelEn: 'Musculoskeletal' },
  { key: 'lymph_nodes', labelId: 'Limfonodus', labelEn: 'Lymph Nodes' },
] as const

export const BEHAVIOR_FLAG_PRESETS = [
  { value: 'aggressive', labelId: 'Agresif', labelEn: 'Aggressive' },
  { value: 'fearful', labelId: 'Penakut / Stres', labelEn: 'Fearful / Anxious' },
  { value: 'muzzle_required', labelId: 'Perlu Muzzle', labelEn: 'Muzzle Required' },
  { value: 'bite_risk', labelId: 'Risiko Gigit', labelEn: 'Bite Risk' },
  { value: 'scratch_risk', labelId: 'Risiko Cakar', labelEn: 'Scratch Risk' },
  { value: 'sedation_needed', labelId: 'Perlu Sedasi', labelEn: 'Sedation Needed' },
] as const

export const FREQUENCY_PRESETS = ['SID (1x/hr)', 'BID (2x/hr)', 'TID (3x/hr)', 'QID (4x/hr)', 'q48h', 'PRN', 'Stat (sekali)'] as const
export const ROUTE_PRESETS = ['PO', 'SC', 'IM', 'IV', 'Topical', 'Ophthalmic', 'Otic', 'Inhalation', 'Rectal'] as const

// ------------------------------------------------------------
// VeNom-aligned Diagnosis Seed (Umum di Klinik Hewan Indonesia)
// ------------------------------------------------------------

export const VENOM_DIAGNOSIS_SEED: DiagnosisSeedItem[] = [
  // Wellness & Preventive
  { code: 'VN-WEL-001', label: 'Routine health check / wellness exam', labelId: 'Pemeriksaan kesehatan rutin', category: 'Wellness' },
  { code: 'VN-WEL-002', label: 'Vaccination encounter', labelId: 'Vaksinasi', category: 'Preventive' },
  { code: 'VN-WEL-003', label: 'Deworming / antiparasitic prophylaxis', labelId: 'Pemberian obat cacing / antiparasit', category: 'Preventive' },

  // Infectious
  { code: 'VN-INF-001', label: 'Feline panleukopenia (FPV)', labelId: 'Panleukopenia kucing (FPV)', category: 'Infectious', species: ['cat'] },
  { code: 'VN-INF-002', label: 'Feline upper respiratory infection (FHV/FCV)', labelId: 'ISPA / Flu kucing (FHV/FCV)', category: 'Infectious', species: ['cat'] },
  { code: 'VN-INF-003', label: 'Canine parvovirus enteritis (CPV)', labelId: 'Parvovirus anjing (CPV)', category: 'Infectious', species: ['dog'] },
  { code: 'VN-INF-004', label: 'Canine distemper (CDV)', labelId: 'Distemper anjing (CDV)', category: 'Infectious', species: ['dog'] },
  { code: 'VN-INF-005', label: 'Feline infectious peritonitis (FIP) suspect', labelId: 'Suspek FIP', category: 'Infectious', species: ['cat'] },
  { code: 'VN-INF-006', label: 'Blood parasite (Ehrlichia / Babesia / Mycoplasma)', labelId: 'Parasit darah (Ehrlichia/Babesia/Mycoplasma)', category: 'Infectious', species: ['cat', 'dog'] },
  { code: 'VN-INF-007', label: 'Feline calicivirus stomatitis / ulcer', labelId: 'Sariawan / Calicivirus kucing', category: 'Infectious', species: ['cat'] },

  // GI
  { code: 'VN-GI-001', label: 'Acute gastroenteritis', labelId: 'Gastroenteritis akut', category: 'Gastrointestinal' },
  { code: 'VN-GI-002', label: 'Intestinal parasitism (helminthiasis / coccidia / giardia)', labelId: 'Parasit usus (cacing/koksidia/giardia)', category: 'Gastrointestinal' },
  { code: 'VN-GI-003', label: 'Constipation / obstipation', labelId: 'Konstipasi / sembelit', category: 'Gastrointestinal' },
  { code: 'VN-GI-004', label: 'Hepatopathy / hepatitis / lipidosis', labelId: 'Gangguan hati / hepatitis', category: 'Gastrointestinal' },
  { code: 'VN-GI-005', label: 'Pancreatitis suspect', labelId: 'Suspek pankreatitis', category: 'Gastrointestinal' },
  { code: 'VN-GI-006', label: 'GI stasis (lagomorph/exotic)', labelId: 'GI stasis (kelinci/eksotik)', category: 'Gastrointestinal', species: ['rabbit', 'exotic'] },

  // Urinary / Renal
  { code: 'VN-UR-001', label: 'Feline lower urinary tract disease (FLUTD)', labelId: 'FLUTD / Gangguan saluran kemih bawah', category: 'Urinary', species: ['cat'] },
  { code: 'VN-UR-002', label: 'Urethral obstruction', labelId: 'Obstruksi uretra', category: 'Urinary', species: ['cat', 'dog'] },
  { code: 'VN-UR-003', label: 'Urinary tract infection (UTI) / cystitis', labelId: 'Infeksi saluran kemih (ISK) / Sistitis', category: 'Urinary' },
  { code: 'VN-UR-004', label: 'Chronic kidney disease (CKD)', labelId: 'Penyakit ginjal kronis (CKD)', category: 'Renal', species: ['cat', 'dog'] },
  { code: 'VN-UR-005', label: 'Acute kidney injury (AKI)', labelId: 'Gagal ginjal akut (AKI)', category: 'Renal', species: ['cat', 'dog'] },

  // Dermatology & Ear
  { code: 'VN-DER-001', label: 'Dermatophytosis (ringworm / fungal dermatitis)', labelId: 'Jamur / Dermatofitosis', category: 'Dermatology' },
  { code: 'VN-DER-002', label: 'Scabies / notoedric or sarcoptic mange', labelId: 'Scabies / Kudis', category: 'Dermatology' },
  { code: 'VN-DER-003', label: 'Flea / tick infestation & FAD', labelId: 'Infestasi kutu / caplak & FAD', category: 'Dermatology' },
  { code: 'VN-DER-004', label: 'Pyoderma / bacterial dermatitis', labelId: 'Pioderma / Infeksi kulit bakteri', category: 'Dermatology' },
  { code: 'VN-DER-005', label: 'Allergic / atopic dermatitis', labelId: 'Dermatitis alergi / atopik', category: 'Dermatology' },
  { code: 'VN-DER-006', label: 'Abscess / bite wound', labelId: 'Abses / Luka gigitan', category: 'Dermatology' },
  { code: 'VN-EAR-001', label: 'Otitis externa (bacterial / yeast)', labelId: 'Otitis eksterna (radang telinga)', category: 'Ear' },
  { code: 'VN-EAR-002', label: 'Otodectes cynotis (ear mites)', labelId: 'Tungau telinga (Ear mites)', category: 'Ear', species: ['cat', 'dog'] },

  // Eye & Oral
  { code: 'VN-EYE-001', label: 'Conjunctivitis', labelId: 'Konjungtivitis', category: 'Ophthalmology' },
  { code: 'VN-EYE-002', label: 'Corneal ulcer', labelId: 'Ulkus kornea', category: 'Ophthalmology' },
  { code: 'VN-DEN-001', label: 'Periodontal disease / gingivitis / tartar', labelId: 'Penyakit periodontal / gingivitis / karang gigi', category: 'Dental' },
  { code: 'VN-DEN-002', label: 'Feline chronic gingivostomatitis (FCGS)', labelId: 'Gingivostomatitis kronis kucing (FCGS)', category: 'Dental', species: ['cat'] },

  // Trauma / Ortho / Surgery
  { code: 'VN-TRM-001', label: 'Laceration / open wound', labelId: 'Luka robek / luka terbuka', category: 'Trauma' },
  { code: 'VN-TRM-002', label: 'Fracture / suspected fracture', labelId: 'Fraktur / suspek patah tulang', category: 'Orthopedic' },
  { code: 'VN-SRG-001', label: 'Elective ovariohysterectomy (spay)', labelId: 'Steril betina (Ovariohisterektomi)', category: 'Surgery' },
  { code: 'VN-SRG-002', label: 'Elective castration (neuter)', labelId: 'Steril jantan (Kastrasi)', category: 'Surgery' },

  // Respiratory / Cardio / Misc
  { code: 'VN-RSP-001', label: 'Pneumonia / lower respiratory tract infection', labelId: 'Pneumonia / ISPB', category: 'Respiratory' },
  { code: 'VN-CRD-001', label: 'Congestive heart failure / cardiomyopathy', labelId: 'Gagal jantung / kardiomiopati', category: 'Cardiology' },
  { code: 'VN-REP-001', label: 'Pyometra', labelId: 'Piometra', category: 'Reproductive', species: ['cat', 'dog'] },
  { code: 'VN-MET-001', label: 'Anemia (regenerative / non-regenerative)', labelId: 'Anemia', category: 'Hematology' },
  { code: 'VN-TOX-001', label: 'Suspected intoxication / poisoning', labelId: 'Suspek keracunan', category: 'Emergency' },
  { code: 'VN-GEN-001', label: 'Fever of unknown origin (FUO)', labelId: 'Demam tidak diketahui sebabnya (FUO)', category: 'General' },
]

export function searchDiagnosisSeed(
  query: string,
  species?: string | null,
  limit = 12
): DiagnosisSeedItem[] {
  const q = query.trim().toLowerCase()
  const group = species ? resolveSpeciesGroup(species) : null

  return VENOM_DIAGNOSIS_SEED.filter((item) => {
    if (group && group !== 'other' && item.species && !item.species.includes(group)) {
      return false
    }
    if (!q) return true
    return (
      item.code.toLowerCase().includes(q) ||
      item.label.toLowerCase().includes(q) ||
      item.labelId.toLowerCase().includes(q) ||
      item.category.toLowerCase().includes(q)
    )
  }).slice(0, limit)
}

// ------------------------------------------------------------
// Formatter: Etiket Obat & Resume Medis (Cetak / WhatsApp)
// ------------------------------------------------------------

export function formatPrescriptionDoseText(
  doseValue?: number | null,
  doseUnit?: string | null,
  frequency?: string | null,
  route?: string | null,
  durationDays?: number | null
): string {
  const parts: string[] = []
  if (doseValue !== null && doseValue !== undefined && Number(doseValue) > 0) {
    parts.push(`${Number(doseValue)}${doseUnit ? ` ${doseUnit}` : ''}`)
  }
  if (frequency) parts.push(frequency)
  if (route) parts.push(`(${route})`)
  if (durationDays && durationDays > 0) parts.push(`selama ${durationDays} hari`)
  return parts.join(' ').trim()
}

export function formatPrescriptionLabelText(data: PrescriptionLabelData): string {
  const lines: string[] = [
    data.clinicName.toUpperCase(),
    data.branchName,
    '--------------------------------',
    `Tgl    : ${data.dateText}`,
    `Pasien : ${data.petName} (${data.species})`,
    `Pemilik: ${data.ownerName}`,
  ]
  if (data.vetName) lines.push(`Dokter : ${data.vetName}`)
  lines.push('--------------------------------')
  lines.push(
    `${data.drugName}${data.isCompounded ? ' [RACIKAN]' : ''}`
  )
  lines.push(`Jumlah : ${data.totalQtyText}`)
  if (data.doseText) lines.push(`Dosis  : ${data.doseText}`)
  if (data.sigLabel) {
    lines.push(`Aturan : ${data.sigLabel}`)
  } else {
    const autoSig = formatPrescriptionDoseText(
      undefined,
      undefined,
      data.frequency,
      data.route,
      data.durationDays
    )
    if (autoSig) lines.push(`Aturan : ${autoSig}`)
  }
  if (data.compoundNotes) lines.push(`Catatan: ${data.compoundNotes}`)
  lines.push('--------------------------------')
  lines.push('KHUSUS HEWAN • Jauhkan dari jangkauan anak')
  return lines.join('\n')
}

export function formatVisitResumeText(data: VisitResumeData, locale: Locale = 'id'): string {
  const isEn = locale === 'en'
  const lines: string[] = [
    `*${data.clinicName} — ${data.branchName}*`,
    isEn ? 'MEDICAL VISIT SUMMARY' : 'RESUME MEDIS KUNJUNGAN',
    '────────────────────',
  ]
  if (data.visitNumber) lines.push(`${isEn ? 'Visit No' : 'No. Kunjungan'}: ${data.visitNumber}`)
  lines.push(`${isEn ? 'Date' : 'Tanggal'}: ${data.visitDate}`)
  lines.push(`${isEn ? 'Owner' : 'Pemilik'}: ${data.ownerName}${data.ownerPhone ? ` (${data.ownerPhone})` : ''}`)
  lines.push(
    `${isEn ? 'Patient' : 'Pasien'}: ${data.petName} (${data.species}${data.breed ? ` / ${data.breed}` : ''}${data.ageText ? `, ${data.ageText}` : ''})`
  )
  if (data.vetName) lines.push(`${isEn ? 'Vet' : 'Dokter'}: ${data.vetName}`)

  const vitalParts: string[] = []
  if (data.weightKg !== null && data.weightKg !== undefined) {
    const delta = data.deltaWeightPct !== null && data.deltaWeightPct !== undefined
      ? ` (${formatDeltaWeightPct(data.deltaWeightPct)})`
      : ''
    vitalParts.push(`BB: ${data.weightKg} kg${delta}`)
  }
  if (data.temperatureC !== null && data.temperatureC !== undefined) vitalParts.push(`T: ${data.temperatureC}°C`)
  if (data.heartRateBpm !== null && data.heartRateBpm !== undefined) vitalParts.push(`HR: ${data.heartRateBpm} bpm`)
  if (data.respiratoryRateRpm !== null && data.respiratoryRateRpm !== undefined) vitalParts.push(`RR: ${data.respiratoryRateRpm} rpm`)
  if (data.bcs) vitalParts.push(`BCS: ${data.bcs}/9`)
  if (data.mcs) vitalParts.push(`MCS: ${getMcsLabel(data.mcs, locale)}`)
  if (vitalParts.length > 0) {
    lines.push(`${isEn ? 'Vitals' : 'Tanda Vital'}: ${vitalParts.join(' • ')}`)
  }

  lines.push('────────────────────')
  if (data.chiefComplaint) {
    lines.push(`*${isEn ? 'Complaint' : 'Keluhan Utama'}:* ${data.chiefComplaint}`)
  }
  if (data.diagnosisLabel || data.diagnosisCode) {
    const dx = [data.diagnosisCode, data.diagnosisLabel].filter(Boolean).join(' — ')
    lines.push(`*${isEn ? 'Diagnosis' : 'Diagnosis'}:* ${dx}`)
  } else if (data.assessment) {
    lines.push(`*${isEn ? 'Assessment' : 'Asesmen'}:* ${data.assessment}`)
  }
  if (data.prognosis) {
    lines.push(`*${isEn ? 'Prognosis' : 'Prognosis'}:* ${getPrognosisLabel(data.prognosis, locale)}`)
  }
  if (data.plan) {
    lines.push(`*${isEn ? 'Plan / Therapy' : 'Terapi / Tindakan'}:* ${data.plan}`)
  }

  const activeRx = data.prescriptions.filter((r) => !r.is_declined)
  if (activeRx.length > 0) {
    lines.push('')
    lines.push(`*${isEn ? 'Medications' : 'Daftar Obat / Resep'}:*`)
    activeRx.forEach((rx, idx) => {
      const mode = getDispenseModeLabel(rx.dispense_mode, locale)
      const dose = rx.sig_label || formatPrescriptionDoseText(rx.dose_value, rx.dose_unit, rx.frequency, rx.route, rx.duration_days)
      lines.push(`${idx + 1}. ${rx.drug_name} — ${rx.total_qty} ${rx.qty_unit || ''} [${mode}]${dose ? `\n   ${dose}` : ''}`)
    })
  }

  if (data.declinedItems && data.declinedItems.length > 0) {
    lines.push('')
    lines.push(`*${isEn ? 'Declined Care' : 'Tindakan Ditunda/Ditolak'}:* ${data.declinedItems.join('; ')}`)
  }

  if (data.clientInstructions) {
    lines.push('')
    lines.push(`*${isEn ? 'Home Care Instructions' : 'Instruksi Perawatan Rumah'}:*\n${data.clientInstructions}`)
  }
  if (data.followUpDate) {
    lines.push('')
    lines.push(`*${isEn ? 'Follow-Up Date' : 'Jadwal Kontrol'}:* ${data.followUpDate}`)
  }

  return lines.join('\n')
}
