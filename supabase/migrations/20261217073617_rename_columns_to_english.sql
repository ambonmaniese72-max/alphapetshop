-- ============================================================
-- RENAME ALL INDONESIAN COLUMNS TO ENGLISH (snake_case)
-- ============================================================

-- owners
ALTER TABLE public.owners RENAME COLUMN nama_pemilik TO name;
ALTER TABLE public.owners RENAME COLUMN no_wa TO phone_wa;
ALTER TABLE public.owners RENAME COLUMN alamat TO address;
ALTER TABLE public.owners RENAME COLUMN catatan TO notes;

-- pets
ALTER TABLE public.pets RENAME COLUMN nama_hewan TO name;
ALTER TABLE public.pets RENAME COLUMN jenis_hewan TO species;
ALTER TABLE public.pets RENAME COLUMN ras TO breed;
ALTER TABLE public.pets RENAME COLUMN jenis_kelamin TO gender;
ALTER TABLE public.pets RENAME COLUMN warna_bulu TO color;
ALTER TABLE public.pets RENAME COLUMN umur TO age;

-- services
ALTER TABLE public.services RENAME COLUMN kategori TO category;
ALTER TABLE public.services RENAME COLUMN nama_layanan TO name;
ALTER TABLE public.services RENAME COLUMN harga TO price;

-- queues
ALTER TABLE public.queues RENAME COLUMN kategori TO category;
ALTER TABLE public.queues RENAME COLUMN nomor_antrean TO queue_number;
ALTER TABLE public.queues RENAME COLUMN keluhan_singkat TO complaint;
ALTER TABLE public.queues RENAME COLUMN tgl_antrean TO queue_date;

-- medical_visits
ALTER TABLE public.medical_visits RENAME COLUMN tipe_kunjungan TO visit_type;
ALTER TABLE public.medical_visits RENAME COLUMN berat_badan TO weight_kg;
ALTER TABLE public.medical_visits RENAME COLUMN diagnosa TO diagnosis;
ALTER TABLE public.medical_visits RENAME COLUMN jadwal_kontrol TO follow_up_date;
ALTER TABLE public.medical_visits RENAME COLUMN tgl_masuk TO check_in_at;
ALTER TABLE public.medical_visits RENAME COLUMN tgl_keluar TO check_out_at;

-- visit_logs
ALTER TABLE public.visit_logs RENAME COLUMN tgl TO logged_at;
ALTER TABLE public.visit_logs RENAME COLUMN anamnesa TO anamnesis;
ALTER TABLE public.visit_logs RENAME COLUMN terapi TO therapy;

-- informed_consents
ALTER TABLE public.informed_consents RENAME COLUMN token_unik TO unique_token;
ALTER TABLE public.informed_consents RENAME COLUMN jenis_tindakan TO procedure_type;
ALTER TABLE public.informed_consents RENAME COLUMN pernyataan_risiko TO risk_statement;

-- clinic_medicines
ALTER TABLE public.clinic_medicines RENAME COLUMN nama_obat TO name;
ALTER TABLE public.clinic_medicines RENAME COLUMN satuan_dasar TO base_unit;
ALTER TABLE public.clinic_medicines RENAME COLUMN stok_saat_ini TO current_stock;
ALTER TABLE public.clinic_medicines RENAME COLUMN stok_minimum TO min_stock;
ALTER TABLE public.clinic_medicines RENAME COLUMN harga_satuan TO unit_price;
ALTER TABLE public.clinic_medicines RENAME COLUMN tgl_expired TO expiry_date;

-- visit_medicines
ALTER TABLE public.visit_medicines RENAME COLUMN dosis_dipakai TO dosage_used;
ALTER TABLE public.visit_medicines RENAME COLUMN catatan_dosis TO dosage_notes;

-- retail_products
ALTER TABLE public.retail_products RENAME COLUMN nama_produk TO name;
ALTER TABLE public.retail_products RENAME COLUMN kategori TO category;
ALTER TABLE public.retail_products RENAME COLUMN satuan TO unit;
ALTER TABLE public.retail_products RENAME COLUMN stok_saat_ini TO current_stock;
ALTER TABLE public.retail_products RENAME COLUMN stok_minimum TO min_stock;
ALTER TABLE public.retail_products RENAME COLUMN harga_beli TO cost_price;
ALTER TABLE public.retail_products RENAME COLUMN harga_jual TO selling_price;

-- invoice_items
ALTER TABLE public.invoice_items RENAME COLUMN deskripsi TO description;
ALTER TABLE public.invoice_items RENAME COLUMN harga_satuan TO unit_price;

-- ============================================================
-- UPDATE TRIGGERS TO MATCH NEW ENGLISH COLUMN NAMES
-- ============================================================
CREATE OR REPLACE FUNCTION public.decrement_clinic_medicine_stock()
RETURNS TRIGGER AS $$
BEGIN
    UPDATE public.clinic_medicines
    SET current_stock = current_stock - NEW.dosage_used
    WHERE id = NEW.medicine_id;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.decrement_stock_on_invoice_item()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.item_type = 'retail' AND NEW.reference_id IS NOT NULL THEN
        UPDATE public.retail_products
        SET current_stock = current_stock - NEW.qty::INT
        WHERE id = NEW.reference_id;
    ELSIF NEW.item_type = 'medicine' AND NEW.reference_id IS NOT NULL THEN
        UPDATE public.clinic_medicines
        SET current_stock = current_stock - NEW.qty
        WHERE id = NEW.reference_id;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
