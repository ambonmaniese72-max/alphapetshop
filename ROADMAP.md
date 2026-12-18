# Alpha Pet Shop Surabaya — Project SSOT & Roadmap

> **Single Source of Truth (SSOT)** untuk arsitektur, skema database, prioritas fitur, dan progres pengerjaan sistem ERP Klinik & Retail Alpha Pet Shop Surabaya (Dukuh Kupang Barat).
> **Terakhir diperbarui:** 18 Desember 2026

---

## 1. Tujuan & Prinsip Sistem
- **Jenis Sistem:** Vertical ERP ringan untuk operasional **Retail & Klinik Hewan** (inspirasi: Kreloses).
- **Prioritas Owner Saat Ini:** **Kasir (POS)** dan **Stock Opname** harus berjalan mulus terlebih dahulu, disusul **Komisi Grooming (5%)** dan **Absensi Karyawan**.
- **Prinsip Arsitektur:**
  - Modular per fitur (1 view = 1 tanggung jawab, tanpa file raksasa).
  - Clean UI (Light: putih–biru muda–kuning | Dark: charcoal netral–biru muda, tanpa *AI slop*).
  - Bilingual (`ID / EN`) via `src/composables/useI18n.ts`.
  - Ringan di perangkat kasir (pagination katalog, ikon kategori `lucide-vue-next` tanpa load ratusan foto).

---

## 2. Tech Stack & Lingkungan
| Layer | Teknologi | Keterangan |
| :--- | :--- | :--- |
| Frontend | Vue 3 + Vite + TypeScript | Composition API (`<script setup lang="ts">`) |
| Styling & UI | Tailwind CSS v4 + shadcn-vue | Ikon dari `lucide-vue-next` |
| Backend & DB | Supabase (PostgreSQL) | RLS sementara nonaktif untuk staging |
| Export Struk | jsPDF (PDF A5) + HTML5 Canvas (PNG) | Plus Web Share API / Clipboard untuk WA |
| Hosting | Cloudflare Workers / Pages | Auto-deploy dari GitHub branch `main` |
| Repository | `ambonmaniese72-max/alphapetshop` | `.env`, `data_clean/`, dan skrip lokal di-gitignore |

---

## 3. Skema Database (SSOT)
- `retail_products` — `id`, `sku` (`RTL-0001`), `name`, `category`, `unit`, `current_stock`, `min_stock`, `cost_price`, `selling_price`, `is_active`
- `clinic_medicines` — `id`, `name`, `base_unit`, `current_stock`, `min_stock`, `unit_price`
- `services` — `id`, `category` (`clinic` | `grooming` | `hotel`), `name`, `price`, `is_active`
- `owners` & `pets` — Data klien dan hewan peliharaan
- `medical_visits` & `visit_medicines` — Rekam medis dan pemakaian obat pecahan
- `invoices` — `id`, `owner_id`, `visit_id`, `total_amount`, `status` (`draft` | `unpaid` | `paid`), `payment_method`, `paid_at`, `created_by`, `created_at`, `customer_name`
- `invoice_items` — `id`, `invoice_id`, `item_type` (`retail` | `medicine` | `service`), `reference_id`, `description`, `qty`, `unit_price`, `subtotal` *(rencana tambah: `staff_id`, `commission_rate`, `commission_amount`)*
- `stock_movements` — Ledger audit pergerakan stok (`sale`, `opname_adjustment`, `restock`, `return`, `damage`)
- *(Rencana Fase 3)* `employees` — `id`, `name`, `role` (`owner` | `admin` | `doctor` | `cashier` | `groomer`), `is_active`
- *(Rencana Fase 3)* `attendances` — `id`, `employee_id`, `date`, `check_in`, `check_out`, `status` (`hadir` | `izin` | `sakit` | `alpha`), `notes`

---

## 4. Roadmap & Checklist Pengerjaan

### Fase 1 — Fondasi & Data Master [SELESAI]
- [x] Setup Vue 3, TypeScript, Tailwind v4, shadcn-vue, Supabase, Cloudflare Workers.
- [x] Tema warna Light (putih–biru muda–kuning) & Dark (charcoal–biru muda).
- [x] Toggle bahasa `ID / EN` di sidebar.
- [x] Cleaning data Majoo: **1.159 item** (804 retail, 138 obat, 217 jasa) + SKU rapi `RTL-0001` dst.
- [x] Collapsible dropdown sidebar untuk `Sales / Billing`.
- [x] Amankan `.gitignore` (`.env`, `data_clean/`, skrip cleaning lokal).

### Fase 2 — Prioritas Utama: Kasir (POS) & Stock Opname [BERJALAN]
- [x] Pecah `/billing` menjadi 3 view modular (`pos`, `drafts`, `history`).
- [x] Optimasi POS: pagination 24 item + `Load More`, ikon kategori, clamp stok minimal `0`.
- [x] Struk lengkap: **PDF A5**, **Gambar (PNG)**, **WA Gambar**, **WA Teks**, dan **Print**.
- [x] Atomic Checkout via RPC `process_pos_checkout` (insert invoice + items + potong stok + log `stock_movements`).
- [ ] **Verifikasi staging** (`/billing/pos`, `/billing/drafts`, `/billing/history`).
- [ ] **Stock Opname di `/products`:**
  - Tabel daftar produk & obat dengan pencarian nama/SKU + filter kategori/tab.
  - Edit cepat stok fisik (`current_stock`), harga jual (`selling_price`), harga modal (`cost_price`), dan `min_stock`.
  - Filter / badge **Stok Habis (`= 0`)** dan **Stok Menipis (`<= min_stock`)**.
  - Log otomatis ke `stock_movements` saat ada penyesuaian opname.
  - Tombol **Export CSV** untuk arsip fisik.

### Fase 3 — Karyawan, Komisi Grooming 5% & Absensi [TAMBAHAN BARU]
- [ ] **Master Karyawan (`employees`):** Daftar nama karyawan & role (`groomer`, `cashier`, `doctor`, `admin`).
- [ ] **Komisi Grooming 5% di POS:**
  - Saat kasir memilih jasa kategori `grooming`, muncul pilihan **nama groomer**.
  - Sistem otomatis menghitung **komisi 5%** dari subtotal jasa grooming (`commission_amount = subtotal * 0.05`).
  - Disimpan di `invoice_items` (`staff_id`, `commission_rate`, `commission_amount`).
- [ ] **Rekap Komisi Grooming:** Laporan bulanan/harian total transaksi & komisi 5% per nama groomer.
- [ ] **Sistem Absensi (`/attendance`):**
  - Check-in / Check-out harian per karyawan dengan timestamp.
  - Input status khusus (`hadir`, `izin`, `sakit`, `alpha`) + catatan.
  - Rekap absensi bulanan & Export CSV (bisa digabung dengan rekap komisi grooming).

### Fase 4 — Keuangan & Dashboard Operasional [TERJADWAL]
- [ ] **`/finance`:** Rekap penjualan per periode, metode bayar, estimasi **laba kotor**, piutang (`unpaid`), dan Export CSV/Excel.
- [ ] **`/` (Dashboard):** Ringkasan omzet hari ini, jumlah transaksi, alert stok menipis, dan 5 transaksi terakhir.

### Fase 5 — Modul Klinik (Clients & Pets + Medical Records) [TERJADWAL]
- [ ] **`/clients`:** CRUD `owners` & `pets` + nomor WhatsApp terintegrasi ke POS.
- [ ] **`/medical`:** Form kunjungan (`medical_visits`), pemakaian obat pecahan (`visit_medicines`), dan tombol **Kirim ke Kasir**.

### Fase 6 — Keamanan & Go-Live [TERJADWAL]
- [ ] Sistem Auth karyawan dengan role (Owner/Admin, Dokter, Kasir, Groomer).
- [ ] Aktifkan kembali Row Level Security (RLS) di Supabase.
- [ ] Audit log `created_by` & jadwal backup database.

---

## 5. Cara Update Dokumen Ini
Setiap kali menyelesaikan 1 fitur/checklist:
1. Ubah `[ ]` menjadi `[x]` di `ROADMAP.md`.
2. Commit & push bersamaan dengan kode fitur.
