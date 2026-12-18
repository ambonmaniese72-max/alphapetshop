# Alpha Pet Shop Surabaya — Project SSOT & Roadmap

> **Single Source of Truth (SSOT)** untuk arsitektur, skema database, prioritas fitur, dan progres pengerjaan sistem ERP Klinik & Retail Alpha Pet Shop Surabaya (Dukuh Kupang Barat).
> **Terakhir diperbarui:** 18 Desember 2026

---

## 1. Tujuan & Prinsip Sistem
- **Jenis Sistem:** Vertical ERP ringan untuk operasional **Retail & Klinik Hewan** (inspirasi: Kreloses).
- **Prioritas Owner Saat Ini:** **Kasir (POS)** dan **Stock Opname** harus berjalan mulus dan berdampak langsung terlebih dahulu sebelum masuk ke modul klinik lanjutan.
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

## 3. Struktur Folder Penting
- `src/components/billing/ReceiptModal.vue` — Modal struk: PDF, PNG, WA Gambar, WA Teks, Print
- `src/components/ui/` — Komponen shadcn-vue
- `src/composables/useI18n.ts` — Toggle bahasa ID / EN (`localStorage`)
- `src/composables/useReceiptPdf.ts` — Generator PDF A5 & link `wa.me` teks
- `src/composables/useReceiptImage.ts` — Generator struk PNG & share WA gambar
- `src/lib/supabase.ts` — Koneksi Supabase client
- `src/router/index.ts` — Route utama & nested `/billing/*`
- `src/types/database.ts` — TypeScript interfaces tabel database
- `src/views/billing/BillingPosView.vue` — Kasir / POS (pagination 24 item + Load More)
- `src/views/billing/BillingDraftsView.vue` — Daftar tagihan draft / unpaid / hold
- `src/views/billing/BillingHistoryView.vue` — Riwayat transaksi lunas & cetak ulang struk
- `src/views/ClientsView.vue` — Fase 4: Klien & Hewan
- `src/views/MedicalView.vue` — Fase 4: Rekam Medis
- `src/views/ProductsView.vue` — Fase 2: Katalog & Stock Opname
- `src/views/FinanceView.vue` — Fase 3: Laporan Keuangan & Laba
- `src/views/HomeView.vue` — Fase 3: Dashboard Ringkasan Harian

---

## 4. Skema Database Saat Ini (SSOT)
- `retail_products` — `id`, `sku` (`RTL-0001`), `name`, `category`, `unit`, `current_stock`, `min_stock`, `cost_price`, `selling_price`, `is_active`
- `clinic_medicines` — `id`, `name`, `base_unit`, `current_stock`, `min_stock`, `unit_price`
- `services` — `id`, `category` (`clinic` | `grooming` | `hotel`), `name`, `price`, `is_active`
- `owners` & `pets` — Data klien dan hewan peliharaan
- `medical_visits` & `visit_medicines` — Rekam medis dan pemakaian obat pecahan
- `invoices` — `id`, `owner_id`, `visit_id`, `total_amount`, `status` (`draft` | `unpaid` | `paid`), `payment_method`, `paid_at`, `created_by`, `created_at`, `customer_name`
- `invoice_items` — `id`, `invoice_id`, `item_type` (`retail` | `medicine` | `service`), `reference_id`, `description`, `qty`, `unit_price`, `subtotal`

> **Catatan Teknis:** Nomor struk menggunakan format turunan `INV-${id.slice(0, 8).toUpperCase()}` karena tabel `invoices` tidak memiliki kolom `invoice_number`.

---

## 5. Roadmap & Checklist Pengerjaan

### Fase 1 — Fondasi & Data Master [SELESAI]
- [x] Setup Vue 3, TypeScript, Tailwind v4, shadcn-vue, Supabase, Cloudflare Workers.
- [x] Tema warna Light (putih–biru muda–kuning) & Dark (charcoal–biru muda).
- [x] Toggle bahasa `ID / EN` di sidebar.
- [x] Cleaning data Majoo (`laporan_produk_...54ebdd96.xlsx`) dengan reset `!ref`: **1.159 item** (804 retail, 138 obat, 217 jasa) + SKU rapi `RTL-0001` dst.
- [x] Collapsible dropdown sidebar untuk `Sales / Billing`.
- [x] Amankan `.gitignore` (`.env`, `data_clean/`, skrip cleaning lokal).

### Fase 2 — Prioritas Utama: Kasir (POS) & Stock Opname [BERJALAN]
- [x] Pecah `/billing` menjadi 3 view modular (`pos`, `drafts`, `history`).
- [x] Optimasi POS: pagination 24 item + `Load More`, ikon kategori, clamp stok minimal `0`.
- [x] Struk lengkap: **PDF A5**, **Gambar (PNG)**, **WA Gambar**, **WA Teks**, dan **Print**.
- [x] Perbaiki query `BillingDraftsView.vue` & `BillingHistoryView.vue` sesuai skema asli `invoices`.
- [ ] **Verifikasi staging** setelah push terbaru (`/billing/pos`, `/billing/drafts`, `/billing/history`).
- [ ] **Auto-deduct stok** saat checkout berstatus `paid` (trigger PostgreSQL atau RPC Supabase di `invoice_items` / `invoices`).
- [ ] **Stock Opname di `/products`:**
  - Tabel daftar produk & obat dengan pencarian nama/SKU + filter kategori/tab.
  - Edit cepat stok fisik (`current_stock`), harga jual (`selling_price`), harga modal (`cost_price`), dan `min_stock`.
  - Filter / badge khusus **Stok Habis (`= 0`)** dan **Stok Menipis (`<= min_stock`)**.
  - Tombol **Export CSV** untuk arsip fisik.
  - *(Opsional lanjutan)* Tabel `stock_movements` untuk log riwayat barang masuk/keluar/penyesuaian opname.

### Fase 3 — Keuangan & Dashboard Operasional [BERIKUTNYA]
- [ ] **`/finance`:** Rekap penjualan per periode (harian/mingguan/bulanan), metode bayar (`cash` / `qris` / `transfer` / `card`), estimasi **laba kotor** (`selling_price - cost_price`), daftar piutang (`unpaid`), dan Export CSV/Excel.
- [ ] **`/` (Dashboard):** Ringkasan omzet hari ini, jumlah transaksi, alert stok menipis, dan 5 transaksi terakhir.

### Fase 4 — Modul Klinik (Clients & Pets + Medical Records) [TERJADWAL]
- [ ] **`/clients`:** CRUD `owners` & `pets` + nomor WhatsApp terintegrasi ke POS.
- [ ] **`/medical`:** Form kunjungan (`medical_visits`), pemakaian obat pecahan (`visit_medicines`), dan tombol **Kirim ke Kasir** (buat *draft invoice* otomatis di `/billing/drafts`).

### Fase 5 — Keamanan & Go-Live [TERJADWAL]
- [ ] Sistem Auth karyawan dengan role (Owner/Admin, Dokter, Kasir).
- [ ] Aktifkan kembali Row Level Security (RLS) di Supabase.
- [ ] Audit log `created_by` & jadwal backup database.

---

## 6. Cara Update Dokumen Ini
Setiap kali menyelesaikan 1 fitur/checklist:
1. Ubah `[ ]` menjadi `[x]` di `ROADMAP.md`.
2. Commit & push bersamaan dengan kode fitur (`git add ROADMAP.md && git commit -m "docs: update roadmap progress" && git push`).
