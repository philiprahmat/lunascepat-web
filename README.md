# LunasCepat — Simulator Strategi Pelunasan Cicilan

Aplikasi web *mobile-first* ringan berbasis HTML, CSS, dan JavaScript murni untuk membantu mensimulasikan dan membandingkan dua strategi pelunasan kewajiban/cicilan—**Snowball** (nominal terkecil duluan) vs **Avalanche** (bunga/biaya terbesar duluan)—tanpa login, database, atau *backend*.

## Live Demo
Buka langsung di browser:
`https://philiprahmat.github.io/lunascepat-web/`

## Fitur Utama
- **Manajemen Daftar Kewajiban:** Tambah, edit, dan hapus item kewajiban (nama, sisa pokok/tagihan, cicilan minimum bulanan, dan persentase bunga/biaya tahunan).
- **Simulasi Bayar Ekstra Bulanan:** Atur nominal atau *slider* dana tambahan di atas total cicilan minimum untuk melihat pengaruhnya terhadap waktu lunas dan total bunga.
- **Perbandingan Snowball vs Avalanche:** Tampilkan urutan prioritas pelunasan, estimasi jumlah bulan hingga lunas, perkiraan total bunga/biaya, serta selisih penghematan di antara kedua metode.
- **Penyimpanan Lokal & Berbagi Link (Zero Backend):**
  - Data tersimpan otomatis di `localStorage` browser dengan tombol **Reset Data**.
  - **Salin Ringkasan:** Menyalin hasil perbandingan dalam format teks rapi.
  - **Salin Link:** Menyimpan data simulasi ke URL hash (`#data=...`) sehingga dapat dibuka kembali secara *client-side* tanpa server.

## Teknologi yang Digunakan
- HTML5
- CSS3 (*Mobile-First*)
- JavaScript (*Vanilla JS*)
- Browser `localStorage` & URL Hash (`#data=...`)
- GitHub Pages

## Catatan Penggunaan & Privasi
- Seluruh perhitungan dan penyimpanan data berjalan di sisi klien (*browser*) tanpa server/backend.
- Hasil simulasi bersifat estimasi edukatif; sesuaikan dengan ketentuan nyata dari masing-masing penyedia.
- Hindari membagikan tautan `#data=...` jika berisi informasi keuangan pribadi yang bersifat sensitif.

## Menjalankan Secara Lokal
1. *Clone* repositori:
   ```bash
   git clone [https://github.com/philiprahmat/lunascepat-web.git](https://github.com/philiprahmat/lunascepat-web.git)
