# Kontrak database berdasarkan baseline 77db673

## Status dan batas perubahan

Paket 01 memperluas database serta alat operasional. Paket 02 mengintegrasikan
pilihan pedas dan rekomendasi pada backend/frontend. Pajak belum diaktifkan oleh
paket mana pun: 12% adalah angka yang ditemukan di UI, bukan kebijakan bisnis
yang sudah disepakati. Backend pembayaran saat ini masih menghasilkan pajak 0.

Jalankan database dulu, sync-app-permissions, baru integrasi. Jangan mengaktifkan
has_spicy_level untuk menu sebelum backend dan frontend integrasi tersedia.
Simpan 0001_initial_schema.sql tanpa perubahan.

## Pemetaan fitur

| Kebutuhan frontend | Database | API / pekerjaan lanjutan |
|---|---|---|
| Kategori Makanan/Minuman/Camilan/Sambal | app.categories | Sambal ditambahkan 0002; menu aslinya tetap dikelola admin |
| Nama, harga, deskripsi, foto | app.menus | Sudah ada; satu image_url sesuai upload UI saat ini |
| Checkbox level pedas | menus.has_spicy_level | Paket 02 menerima, menyimpan, dan mengembalikan boolean |
| Checkbox rekomendasi | menus.is_recommended | Paket 02 mengirim dan membaca boolean |
| Tidak Pedas/Sedang/Pedas | app.spice_levels | Kode none/medium/hot; pills frontend tetap tiga pilihan |
| Pilihan pelanggan | order_items.spicy_level_code, spicy_label_snapshot | Paket 02 mengirim kode; trigger membuat snapshot label |
| Catatan bebas | order_items.notes | Dipertahankan; legacy notes tidak diparse otomatis |
| Jumlah/harga saat dipesan | order_items.quantity, unit_price_snapshot | Sudah ada; backend mengambil harga dari DB |
| QR dan sesi meja | restaurant_tables, customer_accesses, ordering_sessions | Sudah ada; token akses bukan nomor meja biasa |
| Bayar tunai/QRIS/kartu | app.payments | Frontend kasir masih perlu payment_key, cash_received, debit_card |
| Pajak di keranjang | payments.tax_rate_snapshot, tax_amount | Penyimpanan siap; kalkulasi/preview/struk belum diintegrasikan |
| Laporan | payments, orders, order_items, v_paid_sales_daily | View memisahkan penjualan sebelum pajak dan pajak terkumpul |

## Kontrak pedas

POST/PUT /api/menus menerima has_spicy_level dan is_recommended (boolean).
GET /api/menus mengembalikan dua field tersebut.

Item POST /api/customer/orders:

```json
{
  "menu_id": "20000000-0000-4000-8000-000000000001",
  "quantity": 2,
  "spicy_level_code": "hot",
  "notes": "tanpa bawang"
}
```

Request lengkap tetap memiliki checkout_key UUID. Menu dengan has_spicy_level=true
mewajibkan kode aktif; menu lain menerima null. Paket 02 memasukkan pilihan ke
fingerprint idempotensi. Retry key sama/payload sama mengembalikan order yang sama;
key sama/pilihan berbeda harus ditolak. Request lama tanpa kode masih dapat
diparse, tetapi menu yang sudah diwajibkan memilih level akan ditolak backend.

Database membolehkan null untuk kompatibilitas pesanan lama. Kewajiban memilih
pada menu tertentu divalidasi backend. Trigger menolak kode tidak aktif, kode
yang tidak cocok dengan menu, dan perubahan pilihan pada item historis.
Trigger tidak mengubah histori ketika nama master diubah.

Paket 02 mempertahankan label pedas dalam notes untuk kompatibilitas pembaca
pesanan lama, sekaligus menyimpan kolom terstruktur. Jangan menghitung kedua
representasi sebagai dua modifier atau dua biaya. Pedas tidak menambah harga.

## Kontrak pajak yang harus diselesaikan sebelum aktivasi

Pilih tarif bersama tim; jangan otomatis menganggap angka UI sebagai aturan hukum.
Simpan tarif sebagai pecahan (0.12 = 12%), bukan angka 12. Per pembayaran/satu sesi:

```
subtotal_amount = SUM(unit_price_snapshot * quantity)
tax_amount = round(subtotal_amount * tax_rate_snapshot, 0)
total_amount = subtotal_amount + tax_amount
```

Tarif dan nominal harus dihitung backend, bukan dipercaya dari request pelanggan.
Ketika beberapa checkout digabung, pembulatan dilakukan pada subtotal seluruh
sesi, bukan menjumlahkan pembulatan per checkout. Pembayaran lama tetap tarif 0.
Backend perlu mengirim subtotal/tax/total pada preview kasir dan struk; UI pelanggan
harus menjelaskan estimasi per keranjang versus tagihan gabungan. Backend perlu
memasukkan dua kolom baru ke INSERT payments. Laporan bedakan net_sales dari
gross_collected. Perubahan kebijakan saat sesi terbuka perlu aturan yang disepakati.

## Temuan integrasi kasir di baseline (belum diperbaiki paket 02)

- kasir.js hanya mengirim payment_method. PaymentRequest mewajibkan payment_key,
  dan cash_received untuk tunai. Uang diterima harus input kasir, bukan diasumsikan
  sama dengan tagihan. Simpan key selama retry; jangan generate ulang setiap retry.
- cashier.html memakai debit; backend memakai debit_card.
- GET /api/cashier/sessions hanya mengembalikan sesi terbuka. Jangan menghitung
  penjualan lunas dari daftar itu. Gunakan endpoint statistik sesuai hak akses
  (endpoint laporan admin saat ini tidak otomatis boleh diakses kasir).
- Daftar sesi adalah ringkasan, bukan array items. Ambil GET /sessions/{id} dan
  ratakan orders[].items untuk rincian.
- table_number database bertipe text seperti "1"; kode grid mencari number 1 atau
  "01" sehingga sebagian meja tidak ditemukan. Gunakan ID meja sebagai key dan
  data tabel nyata, bukan asumsi slot 1..6.
- Keranjang dikunci berdasarkan menu ID; dua porsi menu sama dengan level berbeda
  memerlukan cart-line ID/variant key di frontend. DB sudah mendukung beberapa
  order_items untuk menu_id yang sama.
- Halaman antrian, riwayat, dan ketersediaan pada ZIP masih kosong. Kebutuhan status
  dapur/call staff belum memiliki kontrak yang lengkap; jangan mengklaim fitur selesai.

## Izin dan deployment

Role koneksi trio_app berbeda dari role bisnis admin/cashier pada app.users.
RLS backend_access memberi akses backend, bukan membatasi setiap pengguna aplikasi.
Authorization pelanggan/kasir/admin tetap tanggung jawab FastAPI. Browser tidak
boleh menerima DB_APP_PASSWORD atau DB_ADMIN_PASSWORD.

Paket ini menyediakan CI, pemeriksaan migrasi, database lokal, backup dan restore
drill. Tidak mencakup hosting/CD karena target deployment belum ditentukan.
Siapkan HTTPS, origin CORS, URL API frontend, URL QR publik, log, endpoint readiness
DB, migrasi satu kali per rilis, penyimpanan gambar persisten, dan backup terjadwal
setelah target hosting dipilih. Live Server dan uvicorn --reload hanya pengembangan.

Backup db_backup.py hanya schema app/app_meta: bukan full Supabase project backup.
Salin backend/static/menu-images secara terpisah bila gambar tersimpan di disk.
Role global, autentikasi Supabase, object storage, dan konfigurasi platform tidak
termasuk. Restore drill mengabaikan owner/grant, menyiapkan nama role trio_app bila
belum ada, dan digunakan untuk verifikasi dengan admin lokal; tidak memulihkan
password aplikasi atau otomatis menyiapkan backend produksi.
