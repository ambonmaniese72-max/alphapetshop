-- ============================================================
-- Migration: Faktur Pembelian (Purchase Invoices) & Stok Terbuang (Stock Waste)
-- Idempotent SQL for Supabase SQL Editor / CLI
-- ============================================================
-- Asumsi tabel & kolom existing yang dirujuk (sesuai kode src/):
--   - public.employees (auth_user_id, role, branch_id, allowed_branches, is_active)
--   - public.retail_products (id, branch_id, name, unit, current_stock)
--   - public.clinic_medicines (id, branch_id, name, base_unit, current_stock)
--   - public.stock_movements (branch_id, item_type, reference_id, movement_type,
--       qty_change, stock_before, stock_after, reference_note, created_by)
-- Catatan: movement_type menggunakan 'restock' dan 'damage' (sesuai StockOpnameModal.vue).

-- 1. Helper RLS: cek apakah user authenticated adalah staff aktif dengan akses ke branch_id
CREATE OR REPLACE FUNCTION public.has_branch_access(p_branch_id text)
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
      AND (
        e.role IN ('admin', 'owner')
        OR e.branch_id = p_branch_id
        OR p_branch_id = ANY(COALESCE(e.allowed_branches, ARRAY[]::text[]))
      )
  );
$$;

REVOKE ALL ON FUNCTION public.has_branch_access(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_branch_access(text) TO authenticated;

-- 2. Tabel Faktur Pembelian
CREATE TABLE IF NOT EXISTS public.purchase_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id text NOT NULL,
  invoice_number text,
  supplier_name text NOT NULL,
  purchase_date date NOT NULL DEFAULT CURRENT_DATE,
  total_amount numeric(14,2) NOT NULL DEFAULT 0,
  notes text,
  created_by text NOT NULL DEFAULT 'staff',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.purchase_invoice_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  purchase_invoice_id uuid NOT NULL REFERENCES public.purchase_invoices(id) ON DELETE CASCADE,
  branch_id text NOT NULL,
  item_type text NOT NULL CHECK (item_type IN ('retail', 'medicine')),
  reference_id uuid NOT NULL,
  item_name text NOT NULL,
  unit text NOT NULL,
  qty numeric(12,2) NOT NULL CHECK (qty > 0),
  unit_cost numeric(14,2) NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
  subtotal numeric(14,2) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_purchase_invoices_branch_date
  ON public.purchase_invoices (branch_id, purchase_date DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_purchase_invoice_items_invoice
  ON public.purchase_invoice_items (purchase_invoice_id);
CREATE INDEX IF NOT EXISTS idx_purchase_invoice_items_branch
  ON public.purchase_invoice_items (branch_id);

-- 3. Tabel Stok Terbuang
CREATE TABLE IF NOT EXISTS public.stock_waste_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id text NOT NULL,
  waste_date date NOT NULL DEFAULT CURRENT_DATE,
  reason text NOT NULL CHECK (reason IN ('expired', 'damaged', 'broken', 'lost', 'other')),
  notes text,
  created_by text NOT NULL DEFAULT 'staff',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.stock_waste_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  waste_entry_id uuid NOT NULL REFERENCES public.stock_waste_entries(id) ON DELETE CASCADE,
  branch_id text NOT NULL,
  item_type text NOT NULL CHECK (item_type IN ('retail', 'medicine')),
  reference_id uuid NOT NULL,
  item_name text NOT NULL,
  unit text NOT NULL,
  qty numeric(12,2) NOT NULL CHECK (qty > 0),
  item_note text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_stock_waste_entries_branch_date
  ON public.stock_waste_entries (branch_id, waste_date DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_stock_waste_items_entry
  ON public.stock_waste_items (waste_entry_id);
CREATE INDEX IF NOT EXISTS idx_stock_waste_items_branch
  ON public.stock_waste_items (branch_id);

-- 4. Row Level Security (berbasis staff aktif & akses branch)
ALTER TABLE public.purchase_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_invoice_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_waste_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_waste_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS purchase_invoices_branch_policy ON public.purchase_invoices;
CREATE POLICY purchase_invoices_branch_policy ON public.purchase_invoices
  FOR ALL TO authenticated
  USING (public.has_branch_access(branch_id))
  WITH CHECK (public.has_branch_access(branch_id));

DROP POLICY IF EXISTS purchase_invoice_items_branch_policy ON public.purchase_invoice_items;
CREATE POLICY purchase_invoice_items_branch_policy ON public.purchase_invoice_items
  FOR ALL TO authenticated
  USING (public.has_branch_access(branch_id))
  WITH CHECK (public.has_branch_access(branch_id));

DROP POLICY IF EXISTS stock_waste_entries_branch_policy ON public.stock_waste_entries;
CREATE POLICY stock_waste_entries_branch_policy ON public.stock_waste_entries
  FOR ALL TO authenticated
  USING (public.has_branch_access(branch_id))
  WITH CHECK (public.has_branch_access(branch_id));

DROP POLICY IF EXISTS stock_waste_items_branch_policy ON public.stock_waste_items;
CREATE POLICY stock_waste_items_branch_policy ON public.stock_waste_items
  FOR ALL TO authenticated
  USING (public.has_branch_access(branch_id))
  WITH CHECK (public.has_branch_access(branch_id));

-- 5. RPC Atomik: Faktur Pembelian (insert header + items + tambah stok + log stock_movements)
CREATE OR REPLACE FUNCTION public.record_purchase_invoice(
  p_branch_id text,
  p_supplier_name text,
  p_invoice_number text DEFAULT NULL,
  p_purchase_date date DEFAULT CURRENT_DATE,
  p_notes text DEFAULT NULL,
  p_created_by text DEFAULT 'staff',
  p_items jsonb DEFAULT '[]'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_invoice_id uuid;
  v_total numeric(14,2) := 0;
  v_item_count integer := 0;
  v_elem jsonb;
  v_item_type text;
  v_ref_id uuid;
  v_qty numeric(12,2);
  v_unit_cost numeric(14,2);
  v_subtotal numeric(14,2);
  v_item_name text;
  v_unit text;
  v_stock_before numeric(12,2);
  v_stock_after numeric(12,2);
  v_ref_note text;
  v_operator text;
  v_supplier text;
  v_inv_no text;
BEGIN
  IF NOT public.has_branch_access(p_branch_id) THEN
    RAISE EXCEPTION 'Akses cabang % ditolak untuk akun ini.', p_branch_id;
  END IF;

  v_supplier := NULLIF(btrim(COALESCE(p_supplier_name, '')), '');
  IF v_supplier IS NULL THEN
    RAISE EXCEPTION 'Nama supplier wajib diisi.';
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Minimal 1 item pembelian harus diisi.';
  END IF;

  v_inv_no := NULLIF(btrim(COALESCE(p_invoice_number, '')), '');
  v_operator := COALESCE(NULLIF(btrim(COALESCE(p_created_by, '')), ''), 'staff');

  INSERT INTO public.purchase_invoices (
    branch_id, invoice_number, supplier_name, purchase_date, total_amount, notes, created_by
  )
  VALUES (
    p_branch_id, v_inv_no, v_supplier, COALESCE(p_purchase_date, CURRENT_DATE), 0, NULLIF(btrim(COALESCE(p_notes, '')), ''), v_operator
  )
  RETURNING id INTO v_invoice_id;

  v_ref_note := format(
    'Faktur Pembelian: %s%s',
    v_supplier,
    CASE WHEN v_inv_no IS NOT NULL THEN ' (' || v_inv_no || ')' ELSE '' END
  );

  FOR v_elem IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_item_type := lower(btrim(COALESCE(v_elem->>'item_type', '')));
    v_ref_id := NULLIF(btrim(COALESCE(v_elem->>'reference_id', '')), '')::uuid;
    v_qty := COALESCE((v_elem->>'qty')::numeric, 0);
    v_unit_cost := COALESCE((v_elem->>'unit_cost')::numeric, 0);

    IF v_item_type NOT IN ('retail', 'medicine') THEN
      RAISE EXCEPTION 'Jenis item tidak valid: %', v_item_type;
    END IF;
    IF v_ref_id IS NULL THEN
      RAISE EXCEPTION 'reference_id wajib diisi.';
    END IF;
    IF v_qty <= 0 THEN
      RAISE EXCEPTION 'Jumlah barang masuk harus lebih dari 0.';
    END IF;
    IF v_unit_cost < 0 THEN
      RAISE EXCEPTION 'Harga beli satuan tidak boleh negatif.';
    END IF;

    IF v_item_type = 'retail' THEN
      IF trunc(v_qty) <> v_qty THEN
        RAISE EXCEPTION 'Jumlah produk retail harus berupa bilangan bulat.';
      END IF;

      SELECT name, unit, current_stock::numeric
        INTO v_item_name, v_unit, v_stock_before
      FROM public.retail_products
      WHERE id = v_ref_id AND branch_id = p_branch_id
      FOR UPDATE;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Produk retail tidak ditemukan di cabang %.', p_branch_id;
      END IF;

      v_stock_after := v_stock_before + v_qty;

      UPDATE public.retail_products
      SET current_stock = v_stock_after::integer
      WHERE id = v_ref_id AND branch_id = p_branch_id;
    ELSE
      SELECT name, base_unit, current_stock::numeric
        INTO v_item_name, v_unit, v_stock_before
      FROM public.clinic_medicines
      WHERE id = v_ref_id AND branch_id = p_branch_id
      FOR UPDATE;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Obat klinik tidak ditemukan di cabang %.', p_branch_id;
      END IF;

      v_stock_after := round((v_stock_before + v_qty)::numeric, 2);

      UPDATE public.clinic_medicines
      SET current_stock = v_stock_after
      WHERE id = v_ref_id AND branch_id = p_branch_id;
    END IF;

    v_subtotal := round((v_qty * v_unit_cost)::numeric, 2);
    v_total := v_total + v_subtotal;
    v_item_count := v_item_count + 1;

    INSERT INTO public.purchase_invoice_items (
      purchase_invoice_id, branch_id, item_type, reference_id, item_name, unit, qty, unit_cost, subtotal
    )
    VALUES (
      v_invoice_id, p_branch_id, v_item_type, v_ref_id, v_item_name, v_unit, v_qty, v_unit_cost, v_subtotal
    );

    INSERT INTO public.stock_movements (
      branch_id, item_type, reference_id, movement_type, qty_change, stock_before, stock_after, reference_note, created_by
    )
    VALUES (
      p_branch_id, v_item_type, v_ref_id, 'restock', v_qty, v_stock_before, v_stock_after, v_ref_note, v_operator
    );
  END LOOP;

  UPDATE public.purchase_invoices
  SET total_amount = v_total
  WHERE id = v_invoice_id AND branch_id = p_branch_id;

  RETURN jsonb_build_object(
    'id', v_invoice_id,
    'supplier_name', v_supplier,
    'invoice_number', v_inv_no,
    'total_amount', v_total,
    'item_count', v_item_count
  );
END;
$$;

REVOKE ALL ON FUNCTION public.record_purchase_invoice(text, text, text, date, text, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_purchase_invoice(text, text, text, date, text, text, jsonb) TO authenticated;

-- 6. RPC Atomik: Stok Terbuang (insert header + items + kurangi stok + log stock_movements)
CREATE OR REPLACE FUNCTION public.record_stock_waste(
  p_branch_id text,
  p_reason text,
  p_waste_date date DEFAULT CURRENT_DATE,
  p_notes text DEFAULT NULL,
  p_created_by text DEFAULT 'staff',
  p_items jsonb DEFAULT '[]'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_entry_id uuid;
  v_item_count integer := 0;
  v_elem jsonb;
  v_item_type text;
  v_ref_id uuid;
  v_qty numeric(12,2);
  v_item_note text;
  v_item_name text;
  v_unit text;
  v_stock_before numeric(12,2);
  v_stock_after numeric(12,2);
  v_ref_note text;
  v_operator text;
  v_reason text;
  v_header_note text;
BEGIN
  IF NOT public.has_branch_access(p_branch_id) THEN
    RAISE EXCEPTION 'Akses cabang % ditolak untuk akun ini.', p_branch_id;
  END IF;

  v_reason := lower(btrim(COALESCE(p_reason, '')));
  IF v_reason NOT IN ('expired', 'damaged', 'broken', 'lost', 'other') THEN
    RAISE EXCEPTION 'Alasan stok terbuang tidak valid: %', v_reason;
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Minimal 1 item stok terbuang harus diisi.';
  END IF;

  v_header_note := NULLIF(btrim(COALESCE(p_notes, '')), '');
  v_operator := COALESCE(NULLIF(btrim(COALESCE(p_created_by, '')), ''), 'staff');

  INSERT INTO public.stock_waste_entries (
    branch_id, waste_date, reason, notes, created_by
  )
  VALUES (
    p_branch_id, COALESCE(p_waste_date, CURRENT_DATE), v_reason, v_header_note, v_operator
  )
  RETURNING id INTO v_entry_id;

  FOR v_elem IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_item_type := lower(btrim(COALESCE(v_elem->>'item_type', '')));
    v_ref_id := NULLIF(btrim(COALESCE(v_elem->>'reference_id', '')), '')::uuid;
    v_qty := COALESCE((v_elem->>'qty')::numeric, 0);
    v_item_note := NULLIF(btrim(COALESCE(v_elem->>'item_note', '')), '');

    IF v_item_type NOT IN ('retail', 'medicine') THEN
      RAISE EXCEPTION 'Jenis item tidak valid: %', v_item_type;
    END IF;
    IF v_ref_id IS NULL THEN
      RAISE EXCEPTION 'reference_id wajib diisi.';
    END IF;
    IF v_qty <= 0 THEN
      RAISE EXCEPTION 'Jumlah stok terbuang harus lebih dari 0.';
    END IF;

    IF v_item_type = 'retail' THEN
      IF trunc(v_qty) <> v_qty THEN
        RAISE EXCEPTION 'Jumlah produk retail harus berupa bilangan bulat.';
      END IF;

      SELECT name, unit, current_stock::numeric
        INTO v_item_name, v_unit, v_stock_before
      FROM public.retail_products
      WHERE id = v_ref_id AND branch_id = p_branch_id
      FOR UPDATE;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Produk retail tidak ditemukan di cabang %.', p_branch_id;
      END IF;

      IF v_stock_before < v_qty THEN
        RAISE EXCEPTION 'Stok "%" tidak cukup (tersedia: % %, diminta: %).', v_item_name, v_stock_before, v_unit, v_qty;
      END IF;

      v_stock_after := v_stock_before - v_qty;

      UPDATE public.retail_products
      SET current_stock = v_stock_after::integer
      WHERE id = v_ref_id AND branch_id = p_branch_id;
    ELSE
      SELECT name, base_unit, current_stock::numeric
        INTO v_item_name, v_unit, v_stock_before
      FROM public.clinic_medicines
      WHERE id = v_ref_id AND branch_id = p_branch_id
      FOR UPDATE;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Obat klinik tidak ditemukan di cabang %.', p_branch_id;
      END IF;

      IF v_stock_before < v_qty THEN
        RAISE EXCEPTION 'Stok "%" tidak cukup (tersedia: % %, diminta: %).', v_item_name, v_stock_before, v_unit, v_qty;
      END IF;

      v_stock_after := round((v_stock_before - v_qty)::numeric, 2);

      UPDATE public.clinic_medicines
      SET current_stock = v_stock_after
      WHERE id = v_ref_id AND branch_id = p_branch_id;
    END IF;

    v_item_count := v_item_count + 1;
    v_ref_note := format(
      'Stok Terbuang (%s)%s',
      v_reason,
      CASE
        WHEN v_item_note IS NOT NULL THEN ': ' || v_item_note
        WHEN v_header_note IS NOT NULL THEN ': ' || v_header_note
        ELSE ''
      END
    );

    INSERT INTO public.stock_waste_items (
      waste_entry_id, branch_id, item_type, reference_id, item_name, unit, qty, item_note
    )
    VALUES (
      v_entry_id, p_branch_id, v_item_type, v_ref_id, v_item_name, v_unit, v_qty, v_item_note
    );

    INSERT INTO public.stock_movements (
      branch_id, item_type, reference_id, movement_type, qty_change, stock_before, stock_after, reference_note, created_by
    )
    VALUES (
      p_branch_id, v_item_type, v_ref_id, 'damage', -v_qty, v_stock_before, v_stock_after, v_ref_note, v_operator
    );
  END LOOP;

  RETURN jsonb_build_object(
    'id', v_entry_id,
    'reason', v_reason,
    'item_count', v_item_count
  );
END;
$$;

REVOKE ALL ON FUNCTION public.record_stock_waste(text, text, date, text, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_stock_waste(text, text, date, text, text, jsonb) TO authenticated;
