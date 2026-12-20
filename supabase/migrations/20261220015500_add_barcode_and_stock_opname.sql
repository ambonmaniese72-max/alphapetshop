-- Migration: barcode columns, stock_opname_sessions, stock_opname_items, adjust_single_stock, finalize_stock_opname
-- (Identik dengan SQL yang dijalankan di Supabase SQL Editor)
ALTER TABLE public.retail_products ADD COLUMN IF NOT EXISTS barcode text;
ALTER TABLE public.clinic_medicines ADD COLUMN IF NOT EXISTS barcode text;
CREATE UNIQUE INDEX IF NOT EXISTS idx_retail_products_barcode_unique
  ON public.retail_products (barcode) WHERE barcode IS NOT NULL AND btrim(barcode) <> '';
CREATE UNIQUE INDEX IF NOT EXISTS idx_clinic_medicines_barcode_unique
  ON public.clinic_medicines (barcode) WHERE barcode IS NOT NULL AND btrim(barcode) <> '';