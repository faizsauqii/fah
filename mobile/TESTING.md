# Laporan Pengujian Aplikasi Mobile JamHijau

Kelompok fah · Anggota N (Syafaq Jiwa Raharjo, 18224050) · diperbarui 19 Desember 2026

## 1. Ringkasan

| Hal | Hasil |
|---|---|
| Tes otomatis (Jest) | **98 lulus dari 98**, 11 suite, ±4 detik |
| Kasus uji terdokumentasi | 24 (TC-01 – TC-24): 23 lulus, 1 sebagian (TC-24, menunggu perbaikan di server Dine-N-Dash) |
| Uji langsung ke server asli | layanan inti, ParkirIn, dan Nominatim berhasil; rekomendasi Dine-N-Dash hilang-timbul (530, lalu kesalahan dependensi) dan ditangani tanpa crash |
| Bug ditemukan | 7, semuanya sudah diperbaiki |
| Temuan performa | request `/risk` pertama di koordinat baru 2–20× lebih lambat daripada request berikutnya |

```bash
cd mobile
npm test
npx jest --verbose
```

## 2. Lingkungan uji

| Hal | Nilai |
|---|---|
| Kerangka uji | Jest 30, `jest-expo` ~58.0.16, `@testing-library/react-native` 14 |
| Aplikasi | Expo SDK 58, React Native 0.88.1, React 19.3.0 |
| Node.js | 22 |
| Layanan inti | `https://fah.stei.site/api` (STB, Cloudflare Tunnel) |
| ParkirIn (EXT-01) | `https://sebatskuy.stei.site/api` |
| Dine-N-Dash (EXT-02, EXT-03) | `https://tandaihadir.stei.site/api` |
| OpenStreetMap Nominatim (EXT-04) | `https://nominatim.openstreetmap.org` |

Tes Jest tidak memanggil jaringan. `fetch` diganti fungsi tiruan sehingga setiap kondisi
(sukses, kosong, 4xx, 5xx, HTML, timeout, jaringan putus) bisa diulang dengan hasil yang sama.
Uji langsung ke server asli dicatat terpisah di bagian 5.

## 3. Kasus uji

Status: **Lulus** = dijalankan dan sesuai harapan. **Sebagian** = dijalankan, tetapi belum semua hasil yang
diharapkan terbukti; alasannya ditulis.

### 3.1 Fungsional dan validasi form

| ID | Skenario | Input / langkah | Hasil yang diharapkan | Bukti | Status |
|---|---|---|---|---|---|
| TC-01 | Validasi Masuk | email `abc`, password kosong | 2 pesan error per field, request tidak dikirim | `validators-test.js` | Lulus |
| TC-02 | Validasi Daftar sama dengan auth-service | nama 81 karakter, nama hanya spasi, password 7 karakter, konfirmasi berbeda, email berspasi | setiap input ditolak; nama 80 karakter diterima | `validators-test.js` | Lulus |
| TC-03 | Validasi Lokasi dan Rencana | koordinat dengan koma desimal; latitude di luar rentang dan longitude bukan angka; jam selesai < jam mulai; 30 Februari; lokasi kosong | koma desimal diterima, sisanya ditolak dengan pesan | `validators-test.js` | Lulus |
| TC-04 | Komponen dasar | tekan Button; Button `loading`; StateView error/kosong; RiskBadge tingkat tidak dikenal | onPress terpanggil; spinner dan tombol nonaktif; pesan + Coba Lagi; tingkat tidak ditebak | `components-test.js` | Lulus |

### 3.2 Integrasi layanan inti (ApiService)

| ID | Skenario | Input / langkah | Hasil yang diharapkan | Bukti | Status |
|---|---|---|---|---|---|
| TC-05 | Login dan sesi | `login()` lalu `getMe(token)` | body ke `/auth/login`; header `Authorization: Bearer` di `/auth/me` | `ApiService-test.js` | Lulus |
| TC-06 | Format error bersama | 400 dengan `details`, 401, 409 | error per field; pesan server dipakai; kode `CONFLICT` | `ApiService-test.js` | Lulus |
| TC-07 | Layanan inti gagal | jaringan putus, tidak menjawab, HTML 530 Cloudflare, 204 | `NETWORK_ERROR`, `TIMEOUT`, `BAD_GATEWAY` tanpa error parsing, `null` | `ApiService-test.js` | Lulus |

### 3.3 Integrasi ParkirIn

| ID | Skenario | Input / langkah | Hasil yang diharapkan | Bukti | Status |
|---|---|---|---|---|---|
| TC-08 | Terjemahan respons ParkirIn | respons asli `{version, source, data[], count}` | field `lng`→`lon`, jalan kaki dari `distanceKm`, urut jarak; item tidak lengkap dibuang | `ParkirInAdapter-test.js` | Lulus |
| TC-09 | Cache 60 detik | dua panggilan di titik sama dalam 60 detik; panggilan setelah error | panggilan kedua tidak ke jaringan; error tidak di-cache | `ParkirInAdapter-test.js` | Lulus |
| TC-10 | Aturan gabungan parkir + risiko | tingkat KUNING/MERAH, HIJAU, null, semua zona penuh | terdekat; termurah; terdekat; tidak ada saran | `ParkirInAdapter-test.js` | Lulus |
| TC-11 | Parkir terdekat di Detail Rencana | render `NearbyParking` dengan data tiruan | zona "Disarankan" + "Data parkir: ParkirIn" | `NearbyParking-test.js` | Lulus |

### 3.4 Integrasi Dine-N-Dash

| ID | Skenario | Input / langkah | Hasil yang diharapkan | Bukti | Status |
|---|---|---|---|---|---|
| TC-12 | Terjemahan request/respons | input camelCase JamHijau; mode takeaway | dikirim snake_case; `meal_duration_minutes` tidak dikirim saat takeaway; hasil diterjemahkan balik | `DineNDashAdapter-test.js` | Lulus |
| TC-13 | Tingkat risiko perjalanan makan | contoh resmi Dine-N-Dash + data `/risk` tiruan | waktu tiba di kelas 12.20 sesuai dokumentasi mereka; tingkat = terburuk saat jalan kaki + penyebab; jam di luar prakiraan → null | `mealSafety-test.js` | Lulus |
| TC-14 | Layar Makan Siang Aman | isi form, tekan Cari | daftar warung bertingkat risiko + label "Pilihan teraman"; jam kelas sebelum jam berangkat ditolak tanpa request | `MakanSiangScreen-test.js` | Lulus |

### 3.5 Pencarian lokasi (OpenStreetMap Nominatim)

| ID | Skenario | Input / langkah | Hasil yang diharapkan | Bukti | Status |
|---|---|---|---|---|---|
| TC-15 | Adapter Nominatim | query < 3 huruf; respons asli Nominatim; hasil duplikat; query sama dua kali; dua query beruntun; server mati, 429, 503, HTML 200, objek bukan array | ditolak tanpa request; koordinat 4 desimal; duplikat dibuang; cache 10 menit; jeda ≥ 1,1 detik; `PartnerError` dengan pesan ramah | `GeocodingAdapter-test.js` | Lulus |
| TC-16 | Cari nama tempat di Tambah Lokasi | ketik nama tempat → Cari → pilih hasil; tempat tidak ada; server mati | nama, latitude, longitude terisi; "Tempat tidak ditemukan. …"; pesan tanpa crash | `TambahLokasiScreen-test.js` | Lulus |

### 3.6 Penanganan kegagalan integrasi

| ID | Skenario | Input / langkah | Hasil yang diharapkan | Bukti | Status |
|---|---|---|---|---|---|
| TC-17 | ParkirIn mati atau membalas aneh | fetch gagal; 503 HTML dari gateway; 200 berisi HTML; JSON tanpa `data`; 429 (batas 30 request/menit); tidak menjawab 10 detik | `NETWORK_ERROR`, `UNAVAILABLE`, `BAD_RESPONSE`, `BAD_RESPONSE`, `RATE_LIMITED`, `TIMEOUT`; layar menampilkan "Data ParkirIn tidak tersedia" + Coba Lagi | `ParkirInAdapter-test.js`, `NearbyParking-test.js` | Lulus |
| TC-18 | Dine-N-Dash mati atau menolak | 530 tunnel; 422; 503; 200 tanpa `success`; 200 `success:false` karena dependensi mereka gagal; bentuk lain | `UNAVAILABLE`, `INVALID_REQUEST`, `UNAVAILABLE`, `BAD_RESPONSE`, `DEPENDENCY_ERROR` (pesan "layanan pendukung di server mereka sedang bermasalah" + Coba Lagi); layar tidak crash | `DineNDashAdapter-test.js`, `MakanSiangScreen-test.js` | Lulus |
| TC-19 | Data kosong dan JamHijau gagal | ParkirIn `data: []`; `/risk` gagal di layar Makan | kondisi kosong, bukan error; warung tetap tampil dengan tingkat "tidak diketahui" | `ParkirInAdapter-test.js`, `NearbyParking-test.js`, `mealSafety-test.js` | Lulus |

### 3.7 Pengingat

| ID | Skenario | Input / langkah | Hasil yang diharapkan | Bukti | Status |
|---|---|---|---|---|---|
| TC-20 | Jadwal pengingat | ada jam hijau; tanpa jam hijau; kurang dari 15 menit lagi; sudah lewat; izin ditolak; dijadwalkan dua kali | 15 menit sebelum; sebelum jam mulai; 1 menit dari sekarang; tidak dijadwalkan; pesan jelas; pengingat lama diganti | `reminders-test.js` | Lulus |

### 3.8 Uji manual di perangkat

Perangkat: OPPO Reno11 5G (ColorOS 16, Android 16), APK build 9 Des 2026 dari `main` (`4524ea9`).

| ID | Skenario | Langkah | Hasil yang diharapkan | Status |
|---|---|---|---|---|
| TC-21 | Instalasi APK release | pasang `Aplikasi_Release.apk` di HP Android, buka, masuk dengan akun demo | ikon dan splash JamHijau tampil, data dari `https://fah.stei.site/api` | Lulus (9 Des): APK terpasang, ikon tampil, masuk dengan akun demo, data dari server asli |
| TC-22 | Notifikasi pengingat | di APK, Detail Rencana → Ingatkan Saya untuk rencana dalam waktu dekat | notifikasi muncul di waktu yang dijadwalkan; Batalkan Pengingat menghapusnya | Lulus (10 Des): notifikasi muncul di HP. Tombol Batalkan Pengingat belum dicoba di HP; pembatalan pengingat lama saat diganti diuji di TC-20 |
| TC-23 | Parkir terdekat end-to-end | rencana di lokasi sekitar ITB → Detail Rencana | 4 zona ParkirIn asli dan satu zona disarankan | Lulus (9 Des): 3 zona ParkirIn tampil dalam radius 1 km dari lokasi rencana, Jl. Ir. H. Juanda "Disarankan" karena rencana memuat jam KUNING; 4 zona terbukti lewat adapter untuk titik ITB Ganesha (bagian 5) |
| TC-24 | Makan Siang Aman end-to-end | tab Makan dengan Dine-N-Dash online | warung asli bertingkat risiko | Sebagian: rekomendasi sempat berhasil saat diuji langsung (9 Des 17.32), tetapi gagal karena dependensi mereka saat diuji dari HP. Aplikasi menampilkan pesan `DEPENDENCY_ERROR` + Coba Lagi tanpa crash |

## 4. Kondisi Loading / Success / Empty / Error

Screenshot diambil dari Expo Go atau APK dan disimpan di laporan akhir.

| Layar | Loading | Success | Empty | Error |
|---|---|---|---|---|
| Cek Risiko | "Mencari lokasimu..." lalu "Menilai risiko per jam..." | tingkat per jam + jam hijau terbaik | "Belum ada data prakiraan untuk lokasi ini." | "Izin lokasi ditolak. …" / jaringan putus + Coba Lagi |
| Lokasi, Rencana | spinner | daftar | "Belum ada lokasi tersimpan." / "Belum ada rencana." + petunjuk tombol + | pesan + Coba Lagi; tamu: ajakan masuk |
| Detail Rencana: parkir | "Mencari parkir terdekat..." | zona "Disarankan" + "Data parkir: ParkirIn" | "Tidak ada zona parkir ParkirIn dalam radius 1 km dari lokasi ini." | "Data ParkirIn tidak tersedia: …" + Coba Lagi |
| Makan | "Mengambil lokasi kampus dari Dine-N-Dash..."; tombol Cari Warung berisi spinner | warung + "Pilihan teraman" | "Tidak ada warung yang sempat dikunjungi sebelum kelas. …" | "Data Dine-N-Dash tidak tersedia: server mereka sedang tidak aktif." + Coba Lagi |
| Tambah Lokasi: cari tempat | tombol Cari berisi spinner | daftar hasil + "Data lokasi © OpenStreetMap contributors" | "Tempat tidak ditemukan. Coba nama lain, atau isi koordinat secara manual." | "Data OpenStreetMap tidak tersedia: …" |
| Masuk, Daftar | tombol berisi spinner | masuk ke tab utama | – | error per field / pesan server |

## 5. Uji langsung ke server asli

Dijalankan 6 Des 2026 pukul 23.11 WIB dari laptop, memakai adapter dan ApiService aplikasi
(bukan tiruan), setelah base URL ParkirIn pindah ke `sebatskuy.stei.site`.

| Panggilan | Hasil | Waktu |
|---|---|---|
| EXT-01 ParkirIn `getNearbyParking(ITB Ganesha, 1 km)` | 4 zona: Jl. Ganesha (ITB) 0,2 km / 3 menit jalan kaki, Cihampelas Walk 0,64 km, Jl. Dipatiukur 0,72 km, Jl. Ir. H. Juanda 0,75 km | 256 ms |
| Aturan gabungan dengan data asli | HIJAU → Jl. Ganesha (Rp3.000, terdekat di antara yang termurah); MERAH → Jl. Ganesha (terdekat) | – |
| JamHijau `getRisk(ITB, umum)` | 200, 24 jam prakiraan | 170 ms |
| JamHijau `GET /api/public/green-hours` (`curl`) | 200 setelah di-deploy ke STB | 1,21 s |
| EXT-02 Dine-N-Dash `getCampusLocations()` | `PartnerError UNAVAILABLE` (530): "Data Dine-N-Dash tidak tersedia: server mereka sedang tidak aktif." | 165 ms |
| EXT-04 Nominatim `searchPlaces("Taman Lansia Bandung")` | 2 hasil, mis. Taman Lansia (-6.8976, 107.6312) | 715 ms |

Kegagalan Dine-N-Dash terdeteksi dalam ±0,2 detik dan menghasilkan pesan yang sama dengan
yang tampil di layar, jadi pengguna tidak menunggu sampai batas timeout 10 detik. Pemeriksaan
sebelumnya (17.36 WIB, URL lama `sebatskuy.site`) memberi hasil yang sama.

Pemeriksaan lanjutan Dine-N-Dash:

| Waktu (WIB) | EXT-02 `GET /mobility/locations` | EXT-03 `POST /meal-planning/recommendations` |
|---|---|---|
| 9 Des 13.10 | 200, 79 gedung ITB | 200 `success:false`, kesalahan dependensi (HTTP 404 dari Campus Mobility Service) |
| 9 Des 17.32 | – | 200 `success:true`, daftar warung beserta waktu jalan dan tunggu |
| 9 Des 17.49 dan malam | – | kembali `success:false` dengan kesalahan dependensi yang sama |
| 19 Des 20.23 | 200 | `success:false` dengan kesalahan dependensi yang sama, untuk makan di tempat maupun bungkus |

## 6. Daftar bug

| No | Bug | Ditemukan lewat | Penyebab | Perbaikan |
|---|---|---|---|---|
| B-01 | Label "Jam hijau hari ini" padahal yang dicari rentang 24 jam ke depan, sehingga jam besok tampil sebagai "hari ini" | uji manual di Expo Go | label tidak sesuai logika `greenWindow` | label "Jam hijau terbaik (24 jam ke depan)" + penanda "(besok)" (commit `0d91c79`) |
| B-02 | Ikon status bar tidak terlihat di layar Masuk | uji manual di Expo Go | status bar global bergaya `light` (ikon putih) untuk header hijau, sedangkan layar Masuk berlatar terang | `<StatusBar style="dark" />` di layar Masuk (commit `0d91c79`) |
| B-03 | Ikon dan splash masih aset bawaan template Expo | pengecekan branding sebelum build APK | aset template belum diganti | ikon, ikon adaptif, monokrom, dan splash JamHijau (PR #12) |
| B-04 | 3 paket Expo tidak sesuai versi SDK 58 (`expo-doctor` gagal) | `npx expo-doctor` sebelum build | versi paket tertinggal dari SDK | `npx expo install --fix`, `expo-doctor` 20/20 (PR #12) |
| B-05 | Tes `NearbyParking` macet sampai timeout | Jest | tiruan `useAuth` membuat fungsi `handleAuthError` baru setiap render sehingga `useApiData` memuat ulang terus | tiruan auth dibuat stabil; kode aplikasi sudah benar karena `AuthContext` memakai `useCallback` |
| B-06 | Saat development, `JWT_SECRET` atau `INTERNAL_TOKEN` yang ditulis kosong di `.env` tidak memakai nilai bawaan dev | tes `config.test.js` core-service | operator `??` hanya menangkap `undefined`, bukan string kosong | diganti `\|\|` + tes baru (commit `83b7f0e`) |
| B-07 | Saat rekomendasi Dine-N-Dash gagal di sisi mereka (`success:false`, semua alasan "dependency error: HTTP 404"), layar Makan menampilkan "Tidak ada warung yang sempat dikunjungi" seolah waktunya kurang | uji langsung ke server Dine-N-Dash 9 Des | adapter memperlakukan semua `success:false` sebagai hasil kosong biasa | alasan yang semuanya berupa kegagalan dependensi menjadi `PartnerError` `DEPENDENCY_ERROR`; layar menampilkan pesan kegagalan + Coba Lagi; 3 tes baru |

## 7. Temuan performa

**Request `/risk` pertama di koordinat baru 2–20× lebih lambat daripada request berikutnya.**

Diukur 6 Des 2026 pukul 17.34 WIB dengan `curl` ke `https://fah.stei.site/api/risk`:

| Koordinat | Request pertama | Request kedua |
|---|---|---|
| ITB Ganesha (-6.8915, 107.6107) | 4,35 s | 0,46 s (lalu 0,22–0,32 s) |
| Surabaya (-7.31, 112.72) | 1,60 s | 0,69 s |
| Denpasar (-8.60, 115.21) | 0,68 s | 0,29 s |
| Pekanbaru (0.59, 101.44) | 0,57 s | 0,22 s |

Penyebab: pada request pertama core-service harus mengambil prakiraan cuaca dan kualitas udara
dari Open-Meteo. Request berikutnya dilayani dari cache 60 menit, dengan koordinat dibulatkan
2 desimal (±1 km) sehingga pengguna yang berdekatan berbagi cache.

Dampak dan penanganan di aplikasi:

- Cek Risiko menampilkan kondisi loading sejak lokasi diambil, sehingga jeda 4 detik tidak tampak seperti aplikasi macet.
- Layar Makan memanggil Dine-N-Dash dan `/risk` **bersamaan** (`Promise.all`), sehingga waktu tunggu = yang terlama, bukan jumlah keduanya.
- Timeout layanan inti dan mitra (10 detik) masih jauh di atas kasus terburuk yang terukur (4,35 s).
- Hasil ParkirIn di-cache 60 detik, sehingga membuka ulang Detail Rencana tidak memanggil ParkirIn lagi dan tidak mendekati batas 30 request/menit mereka.

## 8. Evaluasi

- Semua kondisi kegagalan yang disebut di kontrak integrasi dan kebijakan Nominatim (mitra mati, timeout, HTML, 429, 422, 5xx, data kosong, bentuk respons lain) punya tes otomatis dan lulus.
- Uji ke server asli membuktikan adapter ParkirIn dan Nominatim cocok dengan respons mereka yang sebenarnya, dan kegagalan Dine-N-Dash ditangani tanpa crash.
- Instalasi APK, notifikasi pengingat, dan parkir terdekat sudah terbukti di HP (TC-21 – TC-23).
- Belum terbukti: alur Makan Siang Aman dengan data asli Dine-N-Dash di aplikasi (TC-24), karena layanan rekomendasi mereka masih gagal per 19 Des 2026.
- Keterbatasan: tes Jest memakai `fetch` tiruan, jadi perubahan format API mitra hanya tertangkap lewat uji langsung atau saat aplikasi dipakai. Adapter menangani perubahan itu sebagai `BAD_RESPONSE`, bukan crash.
