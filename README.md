# Maintenance Strategy v2

Aplikasi pengelolaan Job Plan (JP) untuk loader Maximo/EAM — UP Bandar Lampung.
Output utama: satu file Excel loader dengan sheet ACTIVE (1. Jobplan, 2. JP Task, 3. JP Labor)
lalu sheet REVISED (1. Jobplan REVISED, 2. JP Task REVISED, 3. JP Labor REVISED).

## Isi folder
| Folder / file | Fungsi |
|---|---|
| `supabase/schema.sql` | tabel + fungsi database. Jalankan sekali di Supabase → SQL Editor (aman dijalankan ulang) |
| `api/rpc.js`, `api/config.js` | server Vercel (penghubung halaman ↔ Supabase, baca FMEA dari Google) |
| `lib/google.js` | baca spreadsheet FMEA (hanya baca) lewat service account |
| `public/` | halaman aplikasi (`index.html`, `app.js`, `logika.js`) |
| `tools/`, `uji/` | uji lokal (tidak ikut di-deploy) |

## Variabel lingkungan Vercel
| Nama | Wajib | Isi |
|---|---|---|
| `SUPABASE_URL` | ya | `https://xxxx.supabase.co` (tanpa `/rest/v1`) |
| `SUPABASE_SERVICE_ROLE_KEY` | ya | kunci *secret* / service_role |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | disarankan | isi file JSON service account (akses baca spreadsheet FMEA) |
| `FMEA_SPREADSHEET_ID` | disarankan | ID / URL spreadsheet FMEA (sheet Master_Asset & Riwayat_FMEA) |
| `WAJIB_LOGIN` | tidak | `ya` bila ingin login email/password Supabase |
| `SUPABASE_ANON_KEY` | bila login | kunci anon/publishable |
| `ALLOWED_EMAILS` | tidak | daftar email yang boleh masuk, pisahkan koma |

Tanpa Google, FMEA bisa diimpor dari CSV lewat `?admin=1` → Impor Data.

## Langkah awal
1. Supabase → SQL Editor → tempel isi `supabase/schema.sql` → Run.
2. Unggah folder ini ke GitHub, impor ke Vercel, isi variabel di atas, Deploy.
3. Buka `https://<app>.vercel.app/?admin=1` → **Impor Data** → unggah file loader eksisting (baseline JP).
4. **Referensi** → Impor Excel → unggah template loader (sheet `code`) untuk Craft/Skill & Person Group.

## Alur JP
- **Edit** pada JP ACTIVE → DRAFT rev+1 (task & labor ikut tersalin). Edit langsung di baris kuning, tersimpan otomatis.
- **Jadikan ACTIVE** → DRAFT jadi ACTIVE, rev lama jadi REVISED. 🗑 pada DRAFT = batal, ACTIVE kembali utuh.
- Edit lagi sebelum diekspor tidak menaikkan rev lagi.
- ⛔ = INACTIVE (rev tetap), ↩ = aktifkan lagi.
- **JP Baru**: bentuk nomor (unit-jenis-JP-bidang-sistem-urut-interval) → pilih FDT FMEA → isian otomatis (bisa diubah) → DRAFT rev 0.
- Kolom **Dasar**: tautkan JP eksisting ke FDT FMEA atau dasar non-FMEA; "Perlu dicek" bila FMEA berubah.
- **Ekspor Loader** → file Excel; load sheet REVISED dahulu di EAM.

## Uji lokal
`./uji/jalankan.sh` (butuh PostgreSQL lokal di /tmp:5433 dan Playwright).
