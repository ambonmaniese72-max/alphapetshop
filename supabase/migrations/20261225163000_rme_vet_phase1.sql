-- ============================================================
-- Migration: RME Vet Phase 1 (AAHA, POVMR, WSAVA, AVMA/VeNom-aligned)
-- File: supabase/migrations/20261225163000_rme_vet_phase1.sql
-- Idempotent SQL — aman dijalankan berulang di Supabase SQL Editor / CLI
--
-- KEPUTUSAN DESAIN YANG DIKUNCI:
--   1B. Cross-branch READ untuk data pasien (pets, owners read-only) & seluruh
--       rekam medis (medical_visits, visit_logs, visit_medicines, informed_consents,
--       pet_problems, visit_vitals, visit_soap, visit_addenda, visit_items,
--       visit_prescriptions, pet_vaccinations, visit_attachments) oleh staff aktif.
--       INSERT/UPDATE/DELETE tetap terkunci ketat per branch_id via public.has_branch_access().
--       queues, clinic_medicines, stock_movements, invoices, invoice_items TETAP
--       terisolasi ketat (SELECT & WRITE) per branch_id.
--   2A. Titik potong stok clinic_medicines & retail_products SATU PINTU saat
--       checkout/pelunasan di POS (process_pos_checkout, record_invoice_payment,
--       reversal di void_invoice). RME tidak memotong stok langsung.
--   3A. Kolom dokter menggunakan vet_staff_id uuid REFERENCES public.employees(id)
--       ON DELETE SET NULL. Kolom created_by lama (-> profiles.id) tetap utuh.
--   4A. Relasi kunjungan <-> tagihan menggunakan invoices.visit_id sebagai
--       SINGLE SOURCE OF TRUTH (tanpa menambah medical_visits.invoice_id).
--
-- PRASYARAT:
--   - public.has_branch_access(text) (dari 20261223052500_add_purchase_and_waste.sql)
--   - Tabel eksisting: branches, profiles, employees, owners, pets, queues,
--     medical_visits, visit_logs, visit_medicines, informed_consents,
--     clinic_medicines, services, invoices, invoice_items, stock_movements.
-- ============================================================

-- ============================================================
-- BLOK 1: CABUT TRIGGER PEMOTONGAN STOK GANDA (BUG DOUBLE/TRIPLE DEDUCTION)
-- ============================================================
-- Alasan teknis:
--   RPC POS (process_pos_checkout, record_invoice_payment, void_invoice) sudah
--   mengunci baris (FOR UPDATE), meng-update current_stock, dan mencatat audit
--   ke stock_movements secara atomik.
--   Trigger lama di bawah ini menyebabkan pemotongan stok 2x–3x:
--     1) trg_decrement_stock_on_invoice (AFTER INSERT ON invoice_items)
--     2) trg_decrement_medicine_stock   (AFTER INSERT ON visit_medicines)
--   Fungsi decrement_stock_on_invoice_item() & decrement_clinic_medicine_stock()
--   SENGAJA tidak di-drop dulu agar rollback darurat cepat jika diperlukan.
--
-- SQL ROLLBACK (HANYA jika darurat — tidak disarankan di produksi):
--   CREATE TRIGGER trg_decrement_stock_on_invoice
--     AFTER INSERT ON public.invoice_items
--     FOR EACH ROW EXECUTE FUNCTION public.decrement_stock_on_invoice_item();
--   CREATE TRIGGER trg_decrement_medicine_stock
--     AFTER INSERT ON public.visit_medicines
--     FOR EACH ROW EXECUTE FUNCTION public.decrement_clinic_medicine_stock();

DROP TRIGGER IF EXISTS trg_decrement_stock_on_invoice ON public.invoice_items;
DROP TRIGGER IF EXISTS trg_decrement_medicine_stock ON public.visit_medicines;

-- ============================================================
-- BLOK 2: HELPER RLS & UTILITAS TRIGGER
-- ============================================================
-- Helper read-only lintas cabang: cek apakah auth.uid() adalah karyawan aktif
CREATE OR REPLACE FUNCTION public.is_active_staff()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.employees e
    WHERE e.auth_user_id = auth.uid()
      AND e.is_active = true
  );
$$;

REVOKE ALL ON FUNCTION public.is_active_staff() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_active_staff() TO authenticated;

-- Helper auto-update kolom updated_at
CREATE OR REPLACE FUNCTION public.set_rme_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

-- ============================================================
-- BLOK 3: PERLUASAN SIGNALMENT PADA public.pets
-- ============================================================
ALTER TABLE public.pets
  ADD COLUMN IF NOT EXISTS dob date,
  ADD COLUMN IF NOT EXISTS is_neutered boolean,
  ADD COLUMN IF NOT EXISTS microchip_no text,
  ADD COLUMN IF NOT EXISTS last_weight_kg numeric(6,2),
  ADD COLUMN IF NOT EXISTS allergies text,
  ADD COLUMN IF NOT EXISTS behavior_flags text[] NOT NULL DEFAULT ARRAY[]::text[],
  ADD COLUMN IF NOT EXISTS blood_type text,
  ADD COLUMN IF NOT EXISTS deceased_at timestamptz,
  ADD COLUMN IF NOT EXISTS photo_url text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'pets_last_weight_kg_nonneg'
      AND conrelid = 'public.pets'::regclass
  ) THEN
    ALTER TABLE public.pets
      ADD CONSTRAINT pets_last_weight_kg_nonneg
      CHECK (last_weight_kg IS NULL OR last_weight_kg >= 0);
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_pets_microchip_no_unique
  ON public.pets (microchip_no)
  WHERE microchip_no IS NOT NULL AND btrim(microchip_no) <> '';

CREATE INDEX IF NOT EXISTS idx_pets_branch_owner
  ON public.pets (branch_id, owner_id);

-- ============================================================
-- BLOK 4: PERLUASAN TRIAGE & PENUGASAN PADA public.queues
-- (CHECK category & status lama TIDAK diubah)
-- ============================================================
ALTER TABLE public.queues
  ADD COLUMN IF NOT EXISTS triage_level text NOT NULL DEFAULT 'standard',
  ADD COLUMN IF NOT EXISTS priority_score smallint NOT NULL DEFAULT 3,
  ADD COLUMN IF NOT EXISTS assigned_vet_id uuid REFERENCES public.employees(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS arrival_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS triage_notes text,
  ADD COLUMN IF NOT EXISTS started_at timestamptz,
  ADD COLUMN IF NOT EXISTS completed_at timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'queues_triage_level_check'
      AND conrelid = 'public.queues'::regclass
  ) THEN
    ALTER TABLE public.queues
      ADD CONSTRAINT queues_triage_level_check
      CHECK (triage_level IN ('emergency', 'urgent', 'standard', 'elective'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'queues_priority_score_check'
      AND conrelid = 'public.queues'::regclass
  ) THEN
    ALTER TABLE public.queues
      ADD CONSTRAINT queues_priority_score_check
      CHECK (priority_score BETWEEN 1 AND 5);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_queues_branch_date_cat_status
  ON public.queues (branch_id, queue_date, category, status, queue_number);

-- ============================================================
-- BLOK 5: PERLUASAN public.medical_visits
-- (Semua kolom & FK lama termasuk created_by -> profiles.id tetap utuh.
--  SENGAJA tidak menambah kolom invoice_id; relasi lewat invoices.visit_id.)
-- ============================================================
ALTER TABLE public.medical_visits
  ADD COLUMN IF NOT EXISTS visit_number text,
  ADD COLUMN IF NOT EXISTS vet_staff_id uuid REFERENCES public.employees(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS chief_complaint text,
  ADD COLUMN IF NOT EXISTS triage_level text NOT NULL DEFAULT 'standard',
  ADD COLUMN IF NOT EXISTS is_locked boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS locked_at timestamptz,
  ADD COLUMN IF NOT EXISTS locked_by uuid REFERENCES public.employees(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS discharge_notes text,
  ADD COLUMN IF NOT EXISTS declined_care_notes text,
  ADD COLUMN IF NOT EXISTS soap_summary_cached text,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'medical_visits_triage_level_check'
      AND conrelid = 'public.medical_visits'::regclass
  ) THEN
    ALTER TABLE public.medical_visits
      ADD CONSTRAINT medical_visits_triage_level_check
      CHECK (triage_level IN ('emergency', 'urgent', 'standard', 'elective'));
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_medical_visits_visit_number_unique
  ON public.medical_visits (branch_id, visit_number)
  WHERE visit_number IS NOT NULL AND btrim(visit_number) <> '';

CREATE INDEX IF NOT EXISTS idx_medical_visits_pet_checkin
  ON public.medical_visits (pet_id, check_in_at DESC);

CREATE INDEX IF NOT EXISTS idx_medical_visits_branch_checkin
  ON public.medical_visits (branch_id, check_in_at DESC);

CREATE INDEX IF NOT EXISTS idx_medical_visits_vet_staff
  ON public.medical_visits (vet_staff_id)
  WHERE vet_staff_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_medical_visits_queue
  ON public.medical_visits (queue_id)
  WHERE queue_id IS NOT NULL;

DROP TRIGGER IF EXISTS trg_medical_visits_updated_at ON public.medical_visits;
CREATE TRIGGER trg_medical_visits_updated_at
  BEFORE UPDATE ON public.medical_visits
  FOR EACH ROW EXECUTE FUNCTION public.set_rme_updated_at();

-- ============================================================
-- BLOK 6: PERLUASAN public.informed_consents
-- (CHECK status 'menunggu'|'disetujui'|'ditolak' tetap utuh)
-- ============================================================
ALTER TABLE public.informed_consents
  ADD COLUMN IF NOT EXISTS consent_type text NOT NULL DEFAULT 'treatment',
  ADD COLUMN IF NOT EXISTS witness_staff_id uuid REFERENCES public.employees(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS signer_name text,
  ADD COLUMN IF NOT EXISTS signer_phone text,
  ADD COLUMN IF NOT EXISTS notes text,
  ADD COLUMN IF NOT EXISTS pet_id uuid REFERENCES public.pets(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'informed_consents_type_check'
      AND conrelid = 'public.informed_consents'::regclass
  ) THEN
    ALTER TABLE public.informed_consents
      ADD CONSTRAINT informed_consents_type_check
      CHECK (consent_type IN (
        'treatment', 'surgery', 'anesthesia',
        'hospitalization', 'euthanasia', 'declined_care', 'other'
      ));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_informed_consents_visit
  ON public.informed_consents (visit_id);

CREATE INDEX IF NOT EXISTS idx_informed_consents_pet
  ON public.informed_consents (pet_id)
  WHERE pet_id IS NOT NULL;

DROP TRIGGER IF EXISTS trg_informed_consents_updated_at ON public.informed_consents;
CREATE TRIGGER trg_informed_consents_updated_at
  BEFORE UPDATE ON public.informed_consents
  FOR EACH ROW EXECUTE FUNCTION public.set_rme_updated_at();

-- ============================================================
-- BLOK 7: TABEL BARU RME VET (POVMR / WSAVA / AVMA / VeNom)
-- ============================================================

-- 7.1 Master Problem List & Clinical Alerts per Pasien
CREATE TABLE IF NOT EXISTS public.pet_problems (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pet_id uuid NOT NULL REFERENCES public.pets(id) ON DELETE CASCADE,
  visit_id uuid REFERENCES public.medical_visits(id) ON DELETE SET NULL,
  branch_id text NOT NULL DEFAULT 'alpha' REFERENCES public.branches(id),
  problem_type text NOT NULL DEFAULT 'problem'
    CHECK (problem_type IN ('problem', 'allergy', 'alert', 'chronic', 'surgical_history')),
  code text,
  title text NOT NULL,
  category text,
  severity text NOT NULL DEFAULT 'moderate'
    CHECK (severity IN ('info', 'low', 'moderate', 'high', 'critical')),
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'chronic', 'resolved', 'inactive')),
  onset_date date,
  resolved_date date,
  notes text,
  noted_by uuid REFERENCES public.employees(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pet_problems_pet_status
  ON public.pet_problems (pet_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_pet_problems_branch
  ON public.pet_problems (branch_id);

DROP TRIGGER IF EXISTS trg_pet_problems_updated_at ON public.pet_problems;
CREATE TRIGGER trg_pet_problems_updated_at
  BEFORE UPDATE ON public.pet_problems
  FOR EACH ROW EXECUTE FUNCTION public.set_rme_updated_at();

-- 7.2 Vital Signs & WSAVA Nutritional/Pain Assessment per Kunjungan
CREATE TABLE IF NOT EXISTS public.visit_vitals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  visit_id uuid NOT NULL REFERENCES public.medical_visits(id) ON DELETE CASCADE,
  branch_id text NOT NULL DEFAULT 'alpha' REFERENCES public.branches(id),
  recorded_at timestamptz NOT NULL DEFAULT now(),
  recorded_by uuid REFERENCES public.employees(id) ON DELETE SET NULL,
  temperature_c numeric(4,1),
  heart_rate_bpm integer CHECK (heart_rate_bpm IS NULL OR heart_rate_bpm >= 0),
  respiratory_rate_rpm integer CHECK (respiratory_rate_rpm IS NULL OR respiratory_rate_rpm >= 0),
  crt_sec numeric(3,1) CHECK (crt_sec IS NULL OR crt_sec >= 0),
  mucous_membrane text
    CHECK (mucous_membrane IS NULL OR mucous_membrane IN (
      'pink', 'pale', 'cyanotic', 'icteric', 'hyperemic', 'tacky', 'other'
    )),
  hydration_status text
    CHECK (hydration_status IS NULL OR hydration_status IN (
      'normal', 'mild_5pct', 'moderate_7pct', 'severe_10pct_plus'
    )),
  spo2_pct numeric(5,2) CHECK (spo2_pct IS NULL OR (spo2_pct >= 0 AND spo2_pct <= 100)),
  bp_systolic integer CHECK (bp_systolic IS NULL OR bp_systolic >= 0),
  bp_diastolic integer CHECK (bp_diastolic IS NULL OR bp_diastolic >= 0),
  weight_kg numeric(6,2) CHECK (weight_kg IS NULL OR weight_kg >= 0),
  prev_weight_kg numeric(6,2) CHECK (prev_weight_kg IS NULL OR prev_weight_kg >= 0),
  delta_weight_pct numeric(6,2),
  bcs smallint CHECK (bcs IS NULL OR (bcs BETWEEN 1 AND 9)),
  mcs text CHECK (mcs IS NULL OR mcs IN ('normal', 'mild_loss', 'moderate_loss', 'severe_loss')),
  pain_score smallint CHECK (pain_score IS NULL OR (pain_score BETWEEN 0 AND 10)),
  mentation text
    CHECK (mentation IS NULL OR mentation IN (
      'BAR', 'QAR', 'depressed', 'obtunded', 'stuporous', 'comatose', 'excited'
    )),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_visit_vitals_visit_recorded
  ON public.visit_vitals (visit_id, recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_visit_vitals_branch
  ON public.visit_vitals (branch_id);

-- 7.3 SOAP Terstruktur (1:1 dengan medical_visits, VeNom-aligned)
CREATE TABLE IF NOT EXISTS public.visit_soap (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  visit_id uuid NOT NULL UNIQUE REFERENCES public.medical_visits(id) ON DELETE CASCADE,
  branch_id text NOT NULL DEFAULT 'alpha' REFERENCES public.branches(id),
  subjective text,
  history_notes text,
  objective text,
  pe_systems jsonb NOT NULL DEFAULT '{}'::jsonb,
  assessment text,
  diagnosis_code text,
  diagnosis_label text,
  differentials jsonb NOT NULL DEFAULT '[]'::jsonb,
  plan text,
  diagnostics_plan text,
  client_instructions text,
  prognosis text
    CHECK (prognosis IS NULL OR prognosis IN ('good', 'guarded', 'poor', 'grave', 'unknown')),
  follow_up_date date,
  follow_up_notes text,
  vet_staff_id uuid REFERENCES public.employees(id) ON DELETE SET NULL,
  is_locked boolean NOT NULL DEFAULT false,
  locked_at timestamptz,
  locked_by uuid REFERENCES public.employees(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_visit_soap_branch
  ON public.visit_soap (branch_id);
CREATE INDEX IF NOT EXISTS idx_visit_soap_dx_code
  ON public.visit_soap (diagnosis_code)
  WHERE diagnosis_code IS NOT NULL;

DROP TRIGGER IF EXISTS trg_visit_soap_updated_at ON public.visit_soap;
CREATE TRIGGER trg_visit_soap_updated_at
  BEFORE UPDATE ON public.visit_soap
  FOR EACH ROW EXECUTE FUNCTION public.set_rme_updated_at();

-- 7.4 Addendum SOAP (APPEND-ONLY — tidak bisa diubah / dihapus)
CREATE TABLE IF NOT EXISTS public.visit_addenda (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  visit_id uuid NOT NULL REFERENCES public.medical_visits(id) ON DELETE CASCADE,
  soap_id uuid REFERENCES public.visit_soap(id) ON DELETE SET NULL,
  branch_id text NOT NULL DEFAULT 'alpha' REFERENCES public.branches(id),
  addendum_type text NOT NULL DEFAULT 'amendment'
    CHECK (addendum_type IN (
      'amendment', 'correction', 'clarification',
      'follow_up', 'lab_result', 'client_comm'
    )),
  content text NOT NULL CHECK (btrim(content) <> ''),
  author_staff_id uuid REFERENCES public.employees(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_visit_addenda_visit_created
  ON public.visit_addenda (visit_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_visit_addenda_branch
  ON public.visit_addenda (branch_id);

-- 7.5 Tindakan / Layanan / Consumables Klinik (Billable & Declined Care)
CREATE TABLE IF NOT EXISTS public.visit_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  visit_id uuid NOT NULL REFERENCES public.medical_visits(id) ON DELETE CASCADE,
  branch_id text NOT NULL DEFAULT 'alpha' REFERENCES public.branches(id),
  item_type text NOT NULL CHECK (item_type IN ('service', 'medicine', 'retail')),
  reference_id uuid,
  description text NOT NULL,
  unit text,
  qty numeric(12,2) NOT NULL DEFAULT 1 CHECK (qty > 0),
  unit_price numeric(14,2) NOT NULL DEFAULT 0 CHECK (unit_price >= 0),
  staff_id uuid REFERENCES public.employees(id) ON DELETE SET NULL,
  is_billable boolean NOT NULL DEFAULT true,
  is_declined boolean NOT NULL DEFAULT false,
  decline_reason text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_visit_items_visit
  ON public.visit_items (visit_id);
CREATE INDEX IF NOT EXISTS idx_visit_items_branch
  ON public.visit_items (branch_id);

DROP TRIGGER IF EXISTS trg_visit_items_updated_at ON public.visit_items;
CREATE TRIGGER trg_visit_items_updated_at
  BEFORE UPDATE ON public.visit_items
  FOR EACH ROW EXECUTE FUNCTION public.set_rme_updated_at();

-- 7.6 Resep & Pemberian Obat (split: in_clinic / take_home / external_rx)
CREATE TABLE IF NOT EXISTS public.visit_prescriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  visit_id uuid NOT NULL REFERENCES public.medical_visits(id) ON DELETE CASCADE,
  branch_id text NOT NULL DEFAULT 'alpha' REFERENCES public.branches(id),
  medicine_id uuid REFERENCES public.clinic_medicines(id) ON DELETE SET NULL,
  drug_name text NOT NULL,
  dispense_mode text NOT NULL DEFAULT 'take_home'
    CHECK (dispense_mode IN ('in_clinic', 'take_home', 'external_rx')),
  is_compounded boolean NOT NULL DEFAULT false,
  compound_notes text,
  dose_value numeric(12,4) CHECK (dose_value IS NULL OR dose_value > 0),
  dose_unit text,
  frequency text,
  duration_days integer CHECK (duration_days IS NULL OR duration_days > 0),
  route text,
  total_qty numeric(12,2) NOT NULL DEFAULT 1 CHECK (total_qty > 0),
  qty_unit text,
  unit_price numeric(14,2) NOT NULL DEFAULT 0 CHECK (unit_price >= 0),
  sig_label text,
  prescribed_by uuid REFERENCES public.employees(id) ON DELETE SET NULL,
  is_billable boolean NOT NULL DEFAULT true,
  is_declined boolean NOT NULL DEFAULT false,
  decline_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_visit_prescriptions_visit
  ON public.visit_prescriptions (visit_id);
CREATE INDEX IF NOT EXISTS idx_visit_prescriptions_medicine
  ON public.visit_prescriptions (medicine_id)
  WHERE medicine_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_visit_prescriptions_branch
  ON public.visit_prescriptions (branch_id);

DROP TRIGGER IF EXISTS trg_visit_prescriptions_updated_at ON public.visit_prescriptions;
CREATE TRIGGER trg_visit_prescriptions_updated_at
  BEFORE UPDATE ON public.visit_prescriptions
  FOR EACH ROW EXECUTE FUNCTION public.set_rme_updated_at();

-- 7.7 Riwayat Vaksinasi (siap pakai Fase 2)
CREATE TABLE IF NOT EXISTS public.pet_vaccinations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pet_id uuid NOT NULL REFERENCES public.pets(id) ON DELETE CASCADE,
  visit_id uuid REFERENCES public.medical_visits(id) ON DELETE SET NULL,
  branch_id text NOT NULL DEFAULT 'alpha' REFERENCES public.branches(id),
  vaccine_name text NOT NULL,
  vaccine_type text,
  manufacturer text,
  batch_lot_no text,
  expiry_date date,
  administered_at timestamptz NOT NULL DEFAULT now(),
  next_due_date date,
  route text,
  injection_site text,
  dose_ml numeric(6,2) CHECK (dose_ml IS NULL OR dose_ml > 0),
  administered_by uuid REFERENCES public.employees(id) ON DELETE SET NULL,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pet_vaccinations_pet_date
  ON public.pet_vaccinations (pet_id, administered_at DESC);
CREATE INDEX IF NOT EXISTS idx_pet_vaccinations_next_due
  ON public.pet_vaccinations (next_due_date)
  WHERE next_due_date IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_pet_vaccinations_branch
  ON public.pet_vaccinations (branch_id);

-- 7.8 Lampiran Medis / Lab / Radiologi (siap pakai Fase 2)
CREATE TABLE IF NOT EXISTS public.visit_attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  visit_id uuid NOT NULL REFERENCES public.medical_visits(id) ON DELETE CASCADE,
  pet_id uuid REFERENCES public.pets(id) ON DELETE CASCADE,
  branch_id text NOT NULL DEFAULT 'alpha' REFERENCES public.branches(id),
  attachment_type text NOT NULL DEFAULT 'photo'
    CHECK (attachment_type IN (
      'photo', 'xray', 'ultrasound', 'lab_report', 'ecg', 'document', 'other'
    )),
  title text,
  file_url text NOT NULL,
  storage_path text,
  mime_type text,
  file_size_bytes bigint CHECK (file_size_bytes IS NULL OR file_size_bytes >= 0),
  notes text,
  uploaded_by uuid REFERENCES public.employees(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_visit_attachments_visit
  ON public.visit_attachments (visit_id);
CREATE INDEX IF NOT EXISTS idx_visit_attachments_pet
  ON public.visit_attachments (pet_id)
  WHERE pet_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_visit_attachments_branch
  ON public.visit_attachments (branch_id);

-- ============================================================
-- BLOK 7.9: TRIGGER IMMUTABILITY (AAHA/POVMR LEGAL RECORD)
-- ============================================================

-- Append-only guard untuk public.visit_addenda
CREATE OR REPLACE FUNCTION public.prevent_visit_addenda_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Tabel visit_addenda bersifat append-only: catatan tidak dapat diubah atau dihapus.';
END;
$$;

DROP TRIGGER IF EXISTS trg_visit_addenda_append_only ON public.visit_addenda;
CREATE TRIGGER trg_visit_addenda_append_only
  BEFORE UPDATE OR DELETE ON public.visit_addenda
  FOR EACH ROW EXECUTE FUNCTION public.prevent_visit_addenda_mutation();

-- Lock guard untuk public.visit_soap
CREATE OR REPLACE FUNCTION public.guard_visit_soap_immutability()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.is_locked THEN
      RAISE EXCEPTION 'SOAP yang sudah terkunci tidak dapat dihapus. Gunakan addendum untuk koreksi.';
    END IF;
    RETURN OLD;
  END IF;

  IF OLD.is_locked THEN
    RAISE EXCEPTION 'SOAP yang sudah terkunci bersifat permanen dan tidak dapat diubah atau dibuka kembali. Gunakan visit_addenda.';
  END IF;

  IF NEW.is_locked AND NOT OLD.is_locked THEN
    NEW.locked_at := COALESCE(NEW.locked_at, now());
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_visit_soap_immutability ON public.visit_soap;
CREATE TRIGGER trg_visit_soap_immutability
  BEFORE UPDATE OR DELETE ON public.visit_soap
  FOR EACH ROW EXECUTE FUNCTION public.guard_visit_soap_immutability();

-- Lock guard untuk public.medical_visits
-- Setelah terkunci, field klinis & status lock tidak boleh berubah atau dihapus.
-- Hanya field siklus operasional (status, check_out_at, updated_at) yang tetap diizinkan.
CREATE OR REPLACE FUNCTION public.guard_medical_visits_immutability()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.is_locked THEN
      RAISE EXCEPTION 'Kunjungan medis yang sudah terkunci tidak dapat dihapus.';
    END IF;
    RETURN OLD;
  END IF;

  IF OLD.is_locked THEN
    IF NEW.is_locked IS DISTINCT FROM true
       OR NEW.pet_id IS DISTINCT FROM OLD.pet_id
       OR NEW.branch_id IS DISTINCT FROM OLD.branch_id
       OR NEW.visit_number IS DISTINCT FROM OLD.visit_number
       OR NEW.visit_type IS DISTINCT FROM OLD.visit_type
       OR NEW.weight_kg IS DISTINCT FROM OLD.weight_kg
       OR NEW.diagnosis IS DISTINCT FROM OLD.diagnosis
       OR NEW.chief_complaint IS DISTINCT FROM OLD.chief_complaint
       OR NEW.triage_level IS DISTINCT FROM OLD.triage_level
       OR NEW.vet_staff_id IS DISTINCT FROM OLD.vet_staff_id
       OR NEW.follow_up_date IS DISTINCT FROM OLD.follow_up_date
       OR NEW.discharge_notes IS DISTINCT FROM OLD.discharge_notes
       OR NEW.declined_care_notes IS DISTINCT FROM OLD.declined_care_notes
       OR NEW.soap_summary_cached IS DISTINCT FROM OLD.soap_summary_cached
       OR NEW.locked_at IS DISTINCT FROM OLD.locked_at
       OR NEW.locked_by IS DISTINCT FROM OLD.locked_by
    THEN
      RAISE EXCEPTION 'Data klinis kunjungan yang sudah terkunci tidak dapat diubah atau dibuka kembali. Gunakan visit_addenda.';
    END IF;
  ELSIF NEW.is_locked THEN
    NEW.locked_at := COALESCE(NEW.locked_at, now());
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_medical_visits_immutability ON public.medical_visits;
CREATE TRIGGER trg_medical_visits_immutability
  BEFORE UPDATE OR DELETE ON public.medical_visits
  FOR EACH ROW EXECUTE FUNCTION public.guard_medical_visits_immutability();

-- ============================================================
-- BLOK 8: ROW LEVEL SECURITY (KEPUTUSAN 1B)
-- Cross-branch SELECT (is_active_staff()), branch-locked WRITE (has_branch_access()).
-- CATATAN: queues, clinic_medicines, stock_movements, invoices, dan invoice_items
-- TIDAK diubah di sini — tetap terisolasi ketat per branch_id.
-- ============================================================

-- 8.1 Tabel eksisting yang dibuka SELECT lintas cabang
ALTER TABLE public.pets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.owners ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.medical_visits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.visit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.visit_medicines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.informed_consents ENABLE ROW LEVEL SECURITY;

-- DROP policy FOR ALL lama + policy baru agar idempoten
DROP POLICY IF EXISTS branch_staff_all_pets ON public.pets;
DROP POLICY IF EXISTS pets_select_active_staff ON public.pets;
DROP POLICY IF EXISTS pets_insert_branch_staff ON public.pets;
DROP POLICY IF EXISTS pets_update_branch_staff ON public.pets;
DROP POLICY IF EXISTS pets_delete_branch_staff ON public.pets;

CREATE POLICY pets_select_active_staff ON public.pets
  FOR SELECT TO authenticated USING (public.is_active_staff());
CREATE POLICY pets_insert_branch_staff ON public.pets
  FOR INSERT TO authenticated WITH CHECK (public.has_branch_access(branch_id));
CREATE POLICY pets_update_branch_staff ON public.pets
  FOR UPDATE TO authenticated
  USING (public.has_branch_access(branch_id))
  WITH CHECK (public.has_branch_access(branch_id));
CREATE POLICY pets_delete_branch_staff ON public.pets
  FOR DELETE TO authenticated USING (public.has_branch_access(branch_id));

DROP POLICY IF EXISTS branch_staff_all_owners ON public.owners;
DROP POLICY IF EXISTS owners_select_active_staff ON public.owners;
DROP POLICY IF EXISTS owners_insert_branch_staff ON public.owners;
DROP POLICY IF EXISTS owners_update_branch_staff ON public.owners;
DROP POLICY IF EXISTS owners_delete_branch_staff ON public.owners;

CREATE POLICY owners_select_active_staff ON public.owners
  FOR SELECT TO authenticated USING (public.is_active_staff());
CREATE POLICY owners_insert_branch_staff ON public.owners
  FOR INSERT TO authenticated WITH CHECK (public.has_branch_access(branch_id));
CREATE POLICY owners_update_branch_staff ON public.owners
  FOR UPDATE TO authenticated
  USING (public.has_branch_access(branch_id))
  WITH CHECK (public.has_branch_access(branch_id));
CREATE POLICY owners_delete_branch_staff ON public.owners
  FOR DELETE TO authenticated USING (public.has_branch_access(branch_id));

DROP POLICY IF EXISTS branch_staff_all_medical_visits ON public.medical_visits;
DROP POLICY IF EXISTS medical_visits_select_active_staff ON public.medical_visits;
DROP POLICY IF EXISTS medical_visits_insert_branch_staff ON public.medical_visits;
DROP POLICY IF EXISTS medical_visits_update_branch_staff ON public.medical_visits;
DROP POLICY IF EXISTS medical_visits_delete_branch_staff ON public.medical_visits;

CREATE POLICY medical_visits_select_active_staff ON public.medical_visits
  FOR SELECT TO authenticated USING (public.is_active_staff());
CREATE POLICY medical_visits_insert_branch_staff ON public.medical_visits
  FOR INSERT TO authenticated WITH CHECK (public.has_branch_access(branch_id));
CREATE POLICY medical_visits_update_branch_staff ON public.medical_visits
  FOR UPDATE TO authenticated
  USING (public.has_branch_access(branch_id))
  WITH CHECK (public.has_branch_access(branch_id));
CREATE POLICY medical_visits_delete_branch_staff ON public.medical_visits
  FOR DELETE TO authenticated USING (public.has_branch_access(branch_id));

DROP POLICY IF EXISTS branch_staff_all_visit_logs ON public.visit_logs;
DROP POLICY IF EXISTS visit_logs_select_active_staff ON public.visit_logs;
DROP POLICY IF EXISTS visit_logs_insert_branch_staff ON public.visit_logs;
DROP POLICY IF EXISTS visit_logs_update_branch_staff ON public.visit_logs;
DROP POLICY IF EXISTS visit_logs_delete_branch_staff ON public.visit_logs;

CREATE POLICY visit_logs_select_active_staff ON public.visit_logs
  FOR SELECT TO authenticated USING (public.is_active_staff());
CREATE POLICY visit_logs_insert_branch_staff ON public.visit_logs
  FOR INSERT TO authenticated WITH CHECK (public.has_branch_access(branch_id));
CREATE POLICY visit_logs_update_branch_staff ON public.visit_logs
  FOR UPDATE TO authenticated
  USING (public.has_branch_access(branch_id))
  WITH CHECK (public.has_branch_access(branch_id));
CREATE POLICY visit_logs_delete_branch_staff ON public.visit_logs
  FOR DELETE TO authenticated USING (public.has_branch_access(branch_id));

DROP POLICY IF EXISTS branch_staff_all_visit_medicines ON public.visit_medicines;
DROP POLICY IF EXISTS visit_medicines_select_active_staff ON public.visit_medicines;
DROP POLICY IF EXISTS visit_medicines_insert_branch_staff ON public.visit_medicines;
DROP POLICY IF EXISTS visit_medicines_update_branch_staff ON public.visit_medicines;
DROP POLICY IF EXISTS visit_medicines_delete_branch_staff ON public.visit_medicines;

CREATE POLICY visit_medicines_select_active_staff ON public.visit_medicines
  FOR SELECT TO authenticated USING (public.is_active_staff());
CREATE POLICY visit_medicines_insert_branch_staff ON public.visit_medicines
  FOR INSERT TO authenticated WITH CHECK (public.has_branch_access(branch_id));
CREATE POLICY visit_medicines_update_branch_staff ON public.visit_medicines
  FOR UPDATE TO authenticated
  USING (public.has_branch_access(branch_id))
  WITH CHECK (public.has_branch_access(branch_id));
CREATE POLICY visit_medicines_delete_branch_staff ON public.visit_medicines
  FOR DELETE TO authenticated USING (public.has_branch_access(branch_id));

DROP POLICY IF EXISTS branch_staff_all_informed_consents ON public.informed_consents;
DROP POLICY IF EXISTS informed_consents_select_active_staff ON public.informed_consents;
DROP POLICY IF EXISTS informed_consents_insert_branch_staff ON public.informed_consents;
DROP POLICY IF EXISTS informed_consents_update_branch_staff ON public.informed_consents;
DROP POLICY IF EXISTS informed_consents_delete_branch_staff ON public.informed_consents;

CREATE POLICY informed_consents_select_active_staff ON public.informed_consents
  FOR SELECT TO authenticated USING (public.is_active_staff());
CREATE POLICY informed_consents_insert_branch_staff ON public.informed_consents
  FOR INSERT TO authenticated WITH CHECK (public.has_branch_access(branch_id));
CREATE POLICY informed_consents_update_branch_staff ON public.informed_consents
  FOR UPDATE TO authenticated
  USING (public.has_branch_access(branch_id))
  WITH CHECK (public.has_branch_access(branch_id));
CREATE POLICY informed_consents_delete_branch_staff ON public.informed_consents
  FOR DELETE TO authenticated USING (public.has_branch_access(branch_id));

-- 8.2 Tabel RME baru
ALTER TABLE public.pet_problems ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.visit_vitals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.visit_soap ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.visit_addenda ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.visit_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.visit_prescriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pet_vaccinations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.visit_attachments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS pet_problems_select_active_staff ON public.pet_problems;
DROP POLICY IF EXISTS pet_problems_insert_branch_staff ON public.pet_problems;
DROP POLICY IF EXISTS pet_problems_update_branch_staff ON public.pet_problems;
DROP POLICY IF EXISTS pet_problems_delete_branch_staff ON public.pet_problems;
CREATE POLICY pet_problems_select_active_staff ON public.pet_problems
  FOR SELECT TO authenticated USING (public.is_active_staff());
CREATE POLICY pet_problems_insert_branch_staff ON public.pet_problems
  FOR INSERT TO authenticated WITH CHECK (public.has_branch_access(branch_id));
CREATE POLICY pet_problems_update_branch_staff ON public.pet_problems
  FOR UPDATE TO authenticated
  USING (public.has_branch_access(branch_id))
  WITH CHECK (public.has_branch_access(branch_id));
CREATE POLICY pet_problems_delete_branch_staff ON public.pet_problems
  FOR DELETE TO authenticated USING (public.has_branch_access(branch_id));

DROP POLICY IF EXISTS visit_vitals_select_active_staff ON public.visit_vitals;
DROP POLICY IF EXISTS visit_vitals_insert_branch_staff ON public.visit_vitals;
DROP POLICY IF EXISTS visit_vitals_update_branch_staff ON public.visit_vitals;
DROP POLICY IF EXISTS visit_vitals_delete_branch_staff ON public.visit_vitals;
CREATE POLICY visit_vitals_select_active_staff ON public.visit_vitals
  FOR SELECT TO authenticated USING (public.is_active_staff());
CREATE POLICY visit_vitals_insert_branch_staff ON public.visit_vitals
  FOR INSERT TO authenticated WITH CHECK (public.has_branch_access(branch_id));
CREATE POLICY visit_vitals_update_branch_staff ON public.visit_vitals
  FOR UPDATE TO authenticated
  USING (public.has_branch_access(branch_id))
  WITH CHECK (public.has_branch_access(branch_id));
CREATE POLICY visit_vitals_delete_branch_staff ON public.visit_vitals
  FOR DELETE TO authenticated USING (public.has_branch_access(branch_id));

DROP POLICY IF EXISTS visit_soap_select_active_staff ON public.visit_soap;
DROP POLICY IF EXISTS visit_soap_insert_branch_staff ON public.visit_soap;
DROP POLICY IF EXISTS visit_soap_update_branch_staff ON public.visit_soap;
DROP POLICY IF EXISTS visit_soap_delete_branch_staff ON public.visit_soap;
CREATE POLICY visit_soap_select_active_staff ON public.visit_soap
  FOR SELECT TO authenticated USING (public.is_active_staff());
CREATE POLICY visit_soap_insert_branch_staff ON public.visit_soap
  FOR INSERT TO authenticated WITH CHECK (public.has_branch_access(branch_id));
CREATE POLICY visit_soap_update_branch_staff ON public.visit_soap
  FOR UPDATE TO authenticated
  USING (public.has_branch_access(branch_id))
  WITH CHECK (public.has_branch_access(branch_id));
CREATE POLICY visit_soap_delete_branch_staff ON public.visit_soap
  FOR DELETE TO authenticated USING (public.has_branch_access(branch_id));

-- visit_addenda: HANYA SELECT & INSERT (append-only)
DROP POLICY IF EXISTS visit_addenda_select_active_staff ON public.visit_addenda;
DROP POLICY IF EXISTS visit_addenda_insert_branch_staff ON public.visit_addenda;
DROP POLICY IF EXISTS visit_addenda_update_branch_staff ON public.visit_addenda;
DROP POLICY IF EXISTS visit_addenda_delete_branch_staff ON public.visit_addenda;
CREATE POLICY visit_addenda_select_active_staff ON public.visit_addenda
  FOR SELECT TO authenticated USING (public.is_active_staff());
CREATE POLICY visit_addenda_insert_branch_staff ON public.visit_addenda
  FOR INSERT TO authenticated WITH CHECK (public.has_branch_access(branch_id));

DROP POLICY IF EXISTS visit_items_select_active_staff ON public.visit_items;
DROP POLICY IF EXISTS visit_items_insert_branch_staff ON public.visit_items;
DROP POLICY IF EXISTS visit_items_update_branch_staff ON public.visit_items;
DROP POLICY IF EXISTS visit_items_delete_branch_staff ON public.visit_items;
CREATE POLICY visit_items_select_active_staff ON public.visit_items
  FOR SELECT TO authenticated USING (public.is_active_staff());
CREATE POLICY visit_items_insert_branch_staff ON public.visit_items
  FOR INSERT TO authenticated WITH CHECK (public.has_branch_access(branch_id));
CREATE POLICY visit_items_update_branch_staff ON public.visit_items
  FOR UPDATE TO authenticated
  USING (public.has_branch_access(branch_id))
  WITH CHECK (public.has_branch_access(branch_id));
CREATE POLICY visit_items_delete_branch_staff ON public.visit_items
  FOR DELETE TO authenticated USING (public.has_branch_access(branch_id));

DROP POLICY IF EXISTS visit_prescriptions_select_active_staff ON public.visit_prescriptions;
DROP POLICY IF EXISTS visit_prescriptions_insert_branch_staff ON public.visit_prescriptions;
DROP POLICY IF EXISTS visit_prescriptions_update_branch_staff ON public.visit_prescriptions;
DROP POLICY IF EXISTS visit_prescriptions_delete_branch_staff ON public.visit_prescriptions;
CREATE POLICY visit_prescriptions_select_active_staff ON public.visit_prescriptions
  FOR SELECT TO authenticated USING (public.is_active_staff());
CREATE POLICY visit_prescriptions_insert_branch_staff ON public.visit_prescriptions
  FOR INSERT TO authenticated WITH CHECK (public.has_branch_access(branch_id));
CREATE POLICY visit_prescriptions_update_branch_staff ON public.visit_prescriptions
  FOR UPDATE TO authenticated
  USING (public.has_branch_access(branch_id))
  WITH CHECK (public.has_branch_access(branch_id));
CREATE POLICY visit_prescriptions_delete_branch_staff ON public.visit_prescriptions
  FOR DELETE TO authenticated USING (public.has_branch_access(branch_id));

DROP POLICY IF EXISTS pet_vaccinations_select_active_staff ON public.pet_vaccinations;
DROP POLICY IF EXISTS pet_vaccinations_insert_branch_staff ON public.pet_vaccinations;
DROP POLICY IF EXISTS pet_vaccinations_update_branch_staff ON public.pet_vaccinations;
DROP POLICY IF EXISTS pet_vaccinations_delete_branch_staff ON public.pet_vaccinations;
CREATE POLICY pet_vaccinations_select_active_staff ON public.pet_vaccinations
  FOR SELECT TO authenticated USING (public.is_active_staff());
CREATE POLICY pet_vaccinations_insert_branch_staff ON public.pet_vaccinations
  FOR INSERT TO authenticated WITH CHECK (public.has_branch_access(branch_id));
CREATE POLICY pet_vaccinations_update_branch_staff ON public.pet_vaccinations
  FOR UPDATE TO authenticated
  USING (public.has_branch_access(branch_id))
  WITH CHECK (public.has_branch_access(branch_id));
CREATE POLICY pet_vaccinations_delete_branch_staff ON public.pet_vaccinations
  FOR DELETE TO authenticated USING (public.has_branch_access(branch_id));

DROP POLICY IF EXISTS visit_attachments_select_active_staff ON public.visit_attachments;
DROP POLICY IF EXISTS visit_attachments_insert_branch_staff ON public.visit_attachments;
DROP POLICY IF EXISTS visit_attachments_update_branch_staff ON public.visit_attachments;
DROP POLICY IF EXISTS visit_attachments_delete_branch_staff ON public.visit_attachments;
CREATE POLICY visit_attachments_select_active_staff ON public.visit_attachments
  FOR SELECT TO authenticated USING (public.is_active_staff());
CREATE POLICY visit_attachments_insert_branch_staff ON public.visit_attachments
  FOR INSERT TO authenticated WITH CHECK (public.has_branch_access(branch_id));
CREATE POLICY visit_attachments_update_branch_staff ON public.visit_attachments
  FOR UPDATE TO authenticated
  USING (public.has_branch_access(branch_id))
  WITH CHECK (public.has_branch_access(branch_id));
CREATE POLICY visit_attachments_delete_branch_staff ON public.visit_attachments
  FOR DELETE TO authenticated USING (public.has_branch_access(branch_id));

-- ============================================================
-- BLOK 9: RPC ATOMIK send_visit_to_billing
-- Membuat / memperbarui draft invoice di POS TANPA memotong stok.
-- Stok dipotong satu pintu di process_pos_checkout / record_invoice_payment.
-- ============================================================
CREATE OR REPLACE FUNCTION public.send_visit_to_billing(
  p_visit_id uuid,
  p_branch_id text,
  p_actor_name text DEFAULT 'vet'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_visit public.medical_visits%ROWTYPE;
  v_actor text;
  v_owner_id uuid;
  v_pet_name text;
  v_owner_name text;
  v_customer_name text;
  v_blocking_inv record;
  v_draft_inv record;
  v_invoice_id uuid;
  v_action text;
  v_item_count integer := 0;
  v_total numeric(14,2) := 0;
BEGIN
  -- 1. Otorisasi cabang
  IF NOT public.has_branch_access(p_branch_id) THEN
    RAISE EXCEPTION 'Akses cabang % ditolak untuk akun ini.', p_branch_id;
  END IF;

  v_actor := COALESCE(NULLIF(btrim(COALESCE(p_actor_name, '')), ''), 'vet');

  -- 2. Kunci baris medical_visits & pastikan milik cabang aktif
  SELECT *
    INTO v_visit
  FROM public.medical_visits
  WHERE id = p_visit_id
    AND branch_id = p_branch_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Kunjungan medis tidak ditemukan di cabang %.', p_branch_id;
  END IF;

  -- 3. Tolak bila sudah ada invoice aktif (paid / partial / unpaid) agar tidak tagihan ganda
  SELECT id, status
    INTO v_blocking_inv
  FROM public.invoices
  WHERE visit_id = p_visit_id
    AND branch_id = p_branch_id
    AND status IN ('paid', 'partial', 'unpaid')
  ORDER BY created_at DESC
  LIMIT 1
  FOR UPDATE;

  IF FOUND THEN
    RAISE EXCEPTION 'Kunjungan ini sudah memiliki tagihan aktif berstatus "%" (ID: %). Void atau kelola langsung dari Kasir POS.',
      v_blocking_inv.status, v_blocking_inv.id;
  END IF;

  -- 4. Hitung total snapshot billable (visit_items + visit_prescriptions non-external)
  SELECT COUNT(*)::integer, COALESCE(SUM(sub.subtotal), 0)::numeric(14,2)
    INTO v_item_count, v_total
  FROM (
    SELECT round((vi.qty * vi.unit_price)::numeric, 2) AS subtotal
    FROM public.visit_items vi
    WHERE vi.visit_id = p_visit_id
      AND vi.branch_id = p_branch_id
      AND vi.is_billable = true
      AND vi.is_declined = false

    UNION ALL

    SELECT round((vp.total_qty * vp.unit_price)::numeric, 2) AS subtotal
    FROM public.visit_prescriptions vp
    WHERE vp.visit_id = p_visit_id
      AND vp.branch_id = p_branch_id
      AND vp.dispense_mode IN ('in_clinic', 'take_home')
      AND vp.is_billable = true
      AND vp.is_declined = false
      AND vp.medicine_id IS NOT NULL
  ) AS sub;

  IF v_item_count = 0 THEN
    RAISE EXCEPTION 'Belum ada tindakan atau obat billable yang dapat dikirim ke Kasir POS.';
  END IF;

  -- 5. Ambil metadata pasien & pemilik
  SELECT p.owner_id, p.name, o.name
    INTO v_owner_id, v_pet_name, v_owner_name
  FROM public.pets p
  LEFT JOIN public.owners o ON o.id = p.owner_id
  WHERE p.id = v_visit.pet_id;

  IF v_owner_name IS NOT NULL AND btrim(v_owner_name) <> '' THEN
    v_customer_name := format('%s (%s)', btrim(v_owner_name), COALESCE(NULLIF(btrim(v_pet_name), ''), 'Pet'));
  ELSE
    v_customer_name := COALESCE(NULLIF(btrim(v_pet_name), ''), 'Clinic Client');
  END IF;

  -- 6. Cek draft invoice existing -> UPDATE header + replace items, atau CREATE baru
  SELECT id
    INTO v_draft_inv
  FROM public.invoices
  WHERE visit_id = p_visit_id
    AND branch_id = p_branch_id
    AND status = 'draft'
  ORDER BY created_at DESC
  LIMIT 1
  FOR UPDATE;

  IF FOUND THEN
    v_invoice_id := v_draft_inv.id;
    v_action := 'updated';

    UPDATE public.invoices
    SET owner_id = v_owner_id,
        customer_name = v_customer_name,
        total_amount = v_total,
        paid_amount = 0,
        balance_due = v_total,
        created_by = v_actor
    WHERE id = v_invoice_id
      AND branch_id = p_branch_id;

    DELETE FROM public.invoice_items
    WHERE invoice_id = v_invoice_id
      AND branch_id = p_branch_id;
  ELSE
    v_action := 'created';

    INSERT INTO public.invoices (
      branch_id, owner_id, visit_id, customer_name,
      total_amount, paid_amount, balance_due, status, created_by
    )
    VALUES (
      p_branch_id, v_owner_id, p_visit_id, v_customer_name,
      v_total, 0, v_total, 'draft', v_actor
    )
    RETURNING id INTO v_invoice_id;
  END IF;

  -- 7. Insert snapshot item tagihan (TANPA memotong stok di sini)
  INSERT INTO public.invoice_items (
    invoice_id, branch_id, item_type, reference_id,
    description, qty, unit_price, subtotal,
    staff_id, commission_rate, commission_amount
  )
  SELECT
    v_invoice_id,
    p_branch_id,
    vi.item_type,
    vi.reference_id,
    vi.description,
    vi.qty,
    vi.unit_price,
    round((vi.qty * vi.unit_price)::numeric, 2),
    COALESCE(vi.staff_id, v_visit.vet_staff_id),
    0,
    0
  FROM public.visit_items vi
  WHERE vi.visit_id = p_visit_id
    AND vi.branch_id = p_branch_id
    AND vi.is_billable = true
    AND vi.is_declined = false

  UNION ALL

  SELECT
    v_invoice_id,
    p_branch_id,
    'medicine',
    vp.medicine_id,
    CASE
      WHEN vp.dispense_mode = 'take_home' THEN vp.drug_name || ' (Resep Pulang)'
      ELSE vp.drug_name
    END,
    vp.total_qty,
    vp.unit_price,
    round((vp.total_qty * vp.unit_price)::numeric, 2),
    COALESCE(vp.prescribed_by, v_visit.vet_staff_id),
    0,
    0
  FROM public.visit_prescriptions vp
  WHERE vp.visit_id = p_visit_id
    AND vp.branch_id = p_branch_id
    AND vp.dispense_mode IN ('in_clinic', 'take_home')
    AND vp.is_billable = true
    AND vp.is_declined = false
    AND vp.medicine_id IS NOT NULL;

  RETURN jsonb_build_object(
    'invoice_id', v_invoice_id,
    'action', v_action,
    'total_amount', v_total,
    'item_count', v_item_count
  );
END;
$$;

REVOKE ALL ON FUNCTION public.send_visit_to_billing(uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.send_visit_to_billing(uuid, text, text) TO authenticated;

-- ============================================================
-- CATATAN MIGRASI DATA LEGACY (OPSIONAL — JALANKAN MANUAL BILA ADA DATA LAMA)
-- Tabel legacy visit_logs & visit_medicines TIDAK dihapus agar data lama aman.
-- ============================================================
/*
-- 1) Cek jumlah baris data legacy terlebih dahulu:
SELECT 'medical_visits' AS tbl, count(*) FROM public.medical_visits
UNION ALL SELECT 'visit_logs', count(*) FROM public.visit_logs
UNION ALL SELECT 'visit_medicines', count(*) FROM public.visit_medicines;

-- 2) Backfill visit_logs terbaru per visit -> visit_soap (idempoten):
INSERT INTO public.visit_soap (
  visit_id, branch_id, subjective, objective, assessment, plan,
  diagnosis_label, follow_up_date, vet_staff_id, is_locked
)
SELECT DISTINCT ON (vl.visit_id)
  vl.visit_id,
  mv.branch_id,
  vl.anamnesis,
  vl.note,
  mv.diagnosis,
  vl.therapy,
  mv.diagnosis,
  mv.follow_up_date,
  mv.vet_staff_id,
  false
FROM public.visit_logs vl
JOIN public.medical_visits mv ON mv.id = vl.visit_id
ORDER BY vl.visit_id, vl.logged_at DESC
ON CONFLICT (visit_id) DO NOTHING;

-- 3) Backfill visit_medicines -> visit_prescriptions (idempoten via note check manual):
INSERT INTO public.visit_prescriptions (
  visit_id, branch_id, medicine_id, drug_name, dispense_mode,
  total_qty, qty_unit, unit_price, sig_label, prescribed_by, is_billable
)
SELECT
  vl.visit_id,
  vm.branch_id,
  vm.medicine_id,
  COALESCE(cm.name, 'Obat Legacy'),
  'in_clinic',
  vm.dosage_used,
  cm.base_unit,
  COALESCE(cm.unit_price, 0),
  vm.dosage_notes,
  mv.vet_staff_id,
  false -- FALSE agar tidak double-bill dengan invoice legacy yang sudah dibuat
FROM public.visit_medicines vm
JOIN public.visit_logs vl ON vl.id = vm.visit_log_id
JOIN public.medical_visits mv ON mv.id = vl.visit_id
LEFT JOIN public.clinic_medicines cm ON cm.id = vm.medicine_id;
*/
