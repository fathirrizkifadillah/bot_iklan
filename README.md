# Senyap — YouTube Ad Skipper

Ekstensi browser **Manifest V3** yang ringan untuk otomatis **membisukan, mempercepat, dan melewati iklan** di **YouTube** (`youtube.com`, `m.youtube.com`) dan **YouTube Music** (`music.youtube.com`).

Cocok buat nemenin tidur sambil dengar lagu atau podcast tanpa kebangun gara-gara suara iklan yang tiba-tiba kenceng.

![Tampilan Popup Senyap](docs/popup-preview.png)

## Fitur Utama

- **Auto-Mute Instan:** Langsung membisukan suara begitu iklan masuk, menahan status bisu di jeda antar iklan beruntun (iklan ke-1 → ke-2 → ke-3), lalu mengembalikan kondisi suara semula saat lagu/podcast lanjut (tidak akan meng-unmute kalau sebelumnya memang kamu mute manual).
- **Auto-Skip Bahasa Indonesia & Inggris:** Mendeteksi dan mengklik tombol `Lewati`, `Lewati iklan`, `Lewati iklan ini`, `Lewati survei`, `Berikutnya`, `Skip`, `Skip Ad`, `Skip Ads`, `Skip survey`, dan kartu pasca-iklan (*interstitial*).
- **Percepat 16x + Lompat Durasi Aman:** Mempercepat iklan dan—setelah melewati jendela tombol skip 5 detik—melompati sisa durasi iklan yang sudah ter-buffer (termasuk iklan panjang > 3 menit dan iklan 2–3x berturut-turut), dengan pengaman agar kecepatan video utama langsung kembali normal seketika tanpa ikut terloncat.
- **Kata Kunci Custom:** Bisa menambah kata kunci tombol skip sendiri langsung dari popup ekstensi.
- **Ringan & Tanpa Tracker:** Hanya menggunakan izin minimal (`storage` dan `activeTab`), tanpa kirim data ke server mana pun.

---

## Cara Pasang (Tanpa Coding, 1 Menit)

Bisa dipasang di **Google Chrome**, **Microsoft Edge**, **Brave**, **Opera**, atau browser berbasis Chromium lainnya.

### 1. Download Ekstensi
- Klik tombol hijau **`<> Code`** di kanan atas halaman GitHub ini → pilih **Download ZIP** *(atau download file `.zip` dari menu **Releases** jika tersedia)*.
- **Ekstrak (Unzip)** file `.zip` tersebut ke folder permanen di komputer kamu (misalnya `Documents\Senyap`). Jangan hapus foldernya setelah dipasang.

*(Atau kalau pakai Git: `git clone <url-repo-ini>`)*

### 2. Muat ke Browser
1. Buka halaman ekstensi browser kamu:
   - Chrome: ketik `chrome://extensions/` di address bar
   - Edge: ketik `edge://extensions/`
   - Brave: ketik `brave://extensions/`
2. Aktifkan **Developer mode** (tombol di pojok kanan atas).
3. Klik **Load unpacked** (Muat yang belum dibuka).
4. Pilih folder hasil ekstrak yang berisi file `manifest.json`.
5. *(Opsional)* Klik ikon puzzle di pojok kanan atas browser lalu **Pin** ikon **Senyap** supaya mudah dipantau.

### 3. Refresh Tab YouTube
Jika kamu sudah membuka tab YouTube sebelum memasang Senyap, tekan **`F5`** sekali (atau klik ikon Senyap lalu tekan tombol **Refresh** di dalam popup). Tab YouTube baru yang dibuka setelahnya langsung otomatis aktif.

---

## Cara Kerja & Catatan Penting

- **Label `MUTE` di toolbar:** Muncul otomatis saat iklan sedang dibisukan di tab aktif, dan hilang saat video utama kembali.
- **Baris `Terakhir` di popup:** Menampilkan aksi terakhir yang dilakukan Senyap (`Klik "lewati" dikirim`, `Lompat durasi iklan`, atau `Iklan dibisukan, menunggu tombol skip`) untuk memudahkan pengecekan.
- **Tentang tombol `Lewati` pada beberapa sesi YouTube:** Pada sebagian eksperimen YouTube, tombol `Lewati` memeriksa `event.isTrusted` dan dapat mengabaikan klik dari JavaScript ekstensi. Jika hal itu terjadi, Senyap tetap melindungi telinga kamu lewat **Auto-Mute**, **Percepat 16x** (dengan penyesuaian otomatis jika buffering), serta **lompat durasi iklan ter-buffer** setelah jendela 5 detik.

---

## Struktur Proyek

```text
├── manifest.json             # Konfigurasi Manifest V3
├── background/
│   └── service-worker.js     # Pengelolaan badge toolbar & statistik lokal
├── content/
│   └── content.js            # Pemantau pemutar YouTube, mute, skip & seek aman
├── popup/
│   ├── popup.html            # Antarmuka pengaturan ekstensi
│   ├── popup.css
│   └── popup.js
├── shared/
│   ├── constants.js          # Daftar selector, kata kunci ID/EN, & konfigurasi default
│   └── ad-logic.js           # Logika murni deteksi tombol, sesi audio, & kalkulasi seek
├── icons/                    # Ikon ekstensi (16, 48, 128 px)
├── scripts/
│   ├── verify.js             # Validasi manifest & pengecekan sintaks JS
│   └── pack.js               # Membuat arsip .zip siap rilis di folder dist/
└── tests/
    └── ad-logic.test.js      # Unit test (Node test runner, tanpa dependency)
```

## Pengembangan & Pengujian

Tidak perlu `npm install` (nol dependency pihak ketiga, cukup Node.js 18+):

```bash
# Validasi manifest & sintaks seluruh file JS
npm run check

# Jalankan unit test
npm test

# Buat file .zip bersih untuk dibagikan / GitHub Releases
npm run pack
```

## Lisensi

[MIT](LICENSE)
