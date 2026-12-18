# Alpha Pet Shop Surabaya — Project SSOT & Roadmap

> **Single Source of Truth (SSOT)** untuk arsitektur, skema database, prioritas fitur, dan progres pengerjaan sistem ERP Klinik & Retail Alpha Pet Shop Surabaya (Dukuh Kupang Barat).
> **Terakhir diperbarui:** 18 Desember 2026

---

## 1. Tujuan & Prinsip Sistem
- **Jenis Sistem:** Vertical ERP ringan untuk operasional **Retail & Klinik Hewan** (pengganti Majoo yang lebih fokus & sesuai alur toko).
- **Prioritas Owner Saat Ini:** **Kasir (POS)** dan **Stock Opname** harus berjalan mulus terlebih dahulu, disusul **Komisi Grooming 5%**, **Shift Kasir**, **Void Nota**, dan **Absensi Karyawan**.
- **Alur Pembayaran QRIS:** Menggunakan **QRIS Statis** dengan notifikasi otomatis di **Livin' by Mandiri** (kasir cek notif masuk, lalu selesaikan transaksi dengan metode `QRIS`). *Dynamic QRIS via Payment Gateway ditunda ke tahap lanjutan jika dibutuhkan.*
- **Prinsip Arsitektur:**
  - Modular per fitur (1 view = 1 tanggung jawab, batas aman ~200–350 baris per file).
  - Clean UI (Light: putih–biru muda–kuning | Dark: charcoal netral–biru muda, tanpa *AI slop*).
  - Bilingual (`ID / EN`) via `src/composables/useI18n.ts`.
  - Ringan di perangkat kasir (pagination katalog, ikon kategori `lucide-vue-next`).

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
- `invoices` — `id`, `owner_id`, `visit_id`, `total_amount`, `status` (`draft` | `unpaid` | `paid` | `void`), `payment_method`, `paid_at`, `created_by`, `created_at`, `customer_name`
- `invoice_items` — `id`, `invoice_id`, `item_type` (`retail` | `medicine` | `service`), `reference_id`, `description`, `qty`, `unit_price`, `subtotal` *(rencana tambah: `staff_id`, `commission_rate`, `commission_amount`)*
- `stock_movements` — Ledger audit pergerakan stok (`sale`, `opname_adjustment`, `restock`, `return`, `damage`)
- *(Rencana Fase 3)* `employees` — `id`, `name`, `role` (`owner` | `admin` | `doctor` | `cashier` | `groomer`), `is_active`
- *(Rencana Fase 3)* `attendances` — `id`, `employee_id`, `date`, `check_in`, `check_out`, `status` (`hadir` | `izin` | `sakit` | `alpha`), `notes`
- *(Rencana Fase 3)* `cashier_shifts` — `id`, `opened_by`, `opening_cash`, `expected_cash`, `actual_cash`, `opened_at`, `closed_at`, `notes`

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
- [x] Alur pembayaran **QRIS Statis** (cek notif otomatis di **Livin' by Mandiri**, lalu klik selesai metode `QRIS`).
- [x] Pecah `ProductsView.vue` menjadi komponen modular (`ProductFormModal.vue`, `StockOpnameModal.vue`).
- [x] **Stock Opname di `/products`:** Filter stok habis/menipis, log otomatis ke `stock_movements`, dan **Export CSV**.
- [ ] Rapikan data stok minus bawaan Majoo (contoh: `RTL-0001 Alas kandang`) lewat Stock Opname.
- [ ] **Void / Batalkan Nota** di `/billing/history` (otomatis mengembalikan stok & catat `stock_movements`).
- [ ] **Buka / Tutup Shift Kasir** (modal awal laci vs rekap kas fisik saat tutup toko).

### Fase 3 — Karyawan, Komisi Grooming 5% & Absensi [BERIKUTNYA]
- [ ] Menu baru di grup **MANAJEMEN → Karyawan & Absensi** (collapsible dropdown).
- [ ] **Master Karyawan (`employees`):** Daftar nama karyawan & role (`groomer`, `cashier`, `doctor`, `admin`).
- [ ] **Komisi Grooming 5% di POS:** Pilih nama groomer saat jasa kategori `grooming` masuk keranjang → hitung otomatis 5% & simpan ke `invoice_items`.
- [ ] **Rekap Komisi Grooming:** Laporan harian/bulanan total transaksi & komisi 5% per nama groomer.
- [ ] **Sistem Absensi (`/attendance`):** Check-in / Check-out harian, status (`hadir`, `izin`, `sakit`, `alpha`), dan Export CSV.

### Fase 4 — Keuangan & Dashboard Operasional [TERJADWAL]
- [ ] **`/finance`:** Rekap penjualan per periode, metode bayar, estimasi **laba kotor**, piutang (`unpaid`), dan Export CSV/Excel.
- [ ] **`/` (Dashboard):** Ringkasan omzet hari ini, jumlah transaksi, alert stok menipis, dan 5 transaksi terakhir.

### Fase 5 — Modul Klinik (Clients & Pets + Medical Records) [TERJADWAL]
- [ ] **`/clients`:** CRUD `owners` & `pets` + nomor WhatsApp terintegrasi ke POS.
- [ ] **`/medical`:** Form kunjungan (`medical_visits`), pemakaian obat pecahan (`visit_medicines`), dan tombol **Kirim ke Kasir**.

### Fase 6 — Keamanan, Go-Live & Pengembangan Lanjutan [TERJADWAL]
- [ ] Sistem Auth karyawan dengan role (Owner/Admin, Dokter, Kasir, Groomer).
- [ ] Aktifkan kembali Row Level Security (RLS) di Supabase.
- [ ] Audit log `created_by` & jadwal backup database.
- [ ] *(Opsional lanjutan)* Integrasi **Dynamic QRIS / Payment Gateway** (Midtrans/Xendit) jika toko membutuhkan auto-verifikasi tanpa cek HP.

---

## 5. Cara Update Dokumen Ini
Setiap kali menyelesaikan 1 fitur/checklist:
1. Ubah `[ ]` menjadi `[x]` di `ROADMAP.md`.
2. Commit & push bersamaan dengan kode fitur.
