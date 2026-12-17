-- ============================================================
-- RETAIL PRODUCTS (Makanan Kucing, Pasir, Aksesoris, dll.)
-- ============================================================
CREATE TABLE public.retail_products (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sku TEXT UNIQUE,
    nama_produk TEXT NOT NULL,
    kategori TEXT NOT NULL DEFAULT 'makanan', -- makanan, pasir, vitamin, aksesoris
    satuan TEXT NOT NULL DEFAULT 'pcs', -- pcs, karung, kaleng, pack
    stok_saat_ini INT NOT NULL DEFAULT 0,
    stok_minimum INT NOT NULL DEFAULT 0,
    harga_beli NUMERIC(12,2) NOT NULL DEFAULT 0,
    harga_jual NUMERIC(12,2) NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Tambah kolom untuk mendukung walk-in customer (tanpa wajib owner_id)
ALTER TABLE public.invoices ALTER COLUMN owner_id DROP NOT NULL;
ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS customer_name TEXT;

-- Trigger otomatis kurangi stok produk ritel / obat saat masuk invoice_items
CREATE OR REPLACE FUNCTION public.decrement_stock_on_invoice_item()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.item_type = 'retail' AND NEW.reference_id IS NOT NULL THEN
        UPDATE public.retail_products
        SET stok_saat_ini = stok_saat_ini - NEW.qty::INT
        WHERE id = NEW.reference_id;
    ELSIF NEW.item_type = 'medicine' AND NEW.reference_id IS NOT NULL THEN
        UPDATE public.clinic_medicines
        SET stok_saat_ini = stok_saat_ini - NEW.qty
        WHERE id = NEW.reference_id;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER trg_decrement_stock_on_invoice
AFTER INSERT ON public.invoice_items
FOR EACH ROW
EXECUTE FUNCTION public.decrement_stock_on_invoice_item();

-- RLS
ALTER TABLE public.retail_products ENABLE ROW LEVEL SECURITY;
CREATE POLICY "staff_all_retail_products" ON public.retail_products
    FOR ALL TO authenticated USING (true) WITH CHECK (true);
