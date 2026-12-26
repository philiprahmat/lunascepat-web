# LunasCepat — Simulator & Perbandingan Strategi Pelunasan Cicilan

Aplikasi web *mobile-first* ringan berbasis HTML, CSS, dan JavaScript murni untuk mensimulasikan dan membandingkan strategi pelunasan kewajiban/cicilan—**Snowball** (nominal terkecil duluan) vs **Avalanche** (bunga/biaya terbesar duluan) serta **Urutan Kustom**—tanpa login, database, atau *backend*.

## Live Demo
Buka langsung di browser:
`https://philiprahmat.github.io/lunascepat-web/`

## Fitur Utama
- **Manajemen Daftar Kewajiban:** Tambah, edit, dan hapus item kewajiban (nama, sisa tagihan, cicilan minimum bulanan, dan persentase bunga/biaya tahunan) dengan validasi input, tombol **Muat Contoh**, dan **Reset Semua Data**.
- **Bayar Ekstra & Target Waktu Lunas:** Atur dana tambahan bulanan (input & *slider* tersinkronisasi) serta perkiraan dana ekstra yang dibutuhkan untuk mengejar target durasi pelunasan tertentu.
- **Skenario Dana Sekali Waktu (*Lump Sum*):** Simulasikan tambahan dana satu kali pada bulan tertentu untuk melihat dampaknya terhadap percepatan lunas dan total bunga.
- **Perbandingan Snowball, Avalanche & Urutan Kustom:** Bandingkan estimasi waktu lunas, perkiraan total bunga/biaya, total dana keluar, urutan prioritas pelunasan, serta peringatan bila cicilan minimum belum menutupi bunga bulanan.
- **Penyimpanan Lokal, Ekspor & Berbagi Link (Zero Backend):**
  - Otomatis tersimpan di `localStorage` browser.
  - **Salin Ringkasan:** Menyalin hasil simulasi dalam format teks rapi.
  - **Salin Link:** Menyimpan data ke URL hash (`#data=...`) agar dapat dibuka kembali secara *client-side*.
  - **Salin / Impor JSON:** Cadangan data ringkas berbasis JSON untuk kemudahan pemindahan atau pemulihan data.

## Teknologi yang Digunakan
- HTML5
- CSS3 (*Mobile-First*)
- JavaScript (*Vanilla JS*)
- Browser `localStorage`, URL Hash (`#data=...`), & JSON
- GitHub Pages

## Catatan Penggunaan & Privasi
- Seluruh perhitungan dan penyimpanan data berjalan di sisi klien (*browser*) tanpa server/*backend*.
- Hasil simulasi bersifat estimasi edukatif; sesuaikan dengan ketentuan nyata masing-masing penyedia.
- Hindari membagikan tautan `#data=...` atau data JSON jika memuat informasi keuangan pribadi yang sensitif.

## Menjalankan Secara Lokal
1. *Clone* repositori:
   ```bash
   git clone [https://github.com/philiprahmat/lunascepat-web.git](https://github.com/philiprahmat/lunascepat-web.git)
