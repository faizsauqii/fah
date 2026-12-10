# JamHijau Mobile (kelompok fah)

Aplikasi React Native (Expo SDK 58) untuk JamHijau: kapan aman beraktivitas di
luar ruangan. Aplikasi memanggil microservice kelompok di `https://fah.stei.site/api`
dua API kelompok lain, yaitu ParkirIn (Sebatskuy) dan Dine-N-Dash (TandaiHadir), serta API publik
OpenStreetMap Nominatim untuk mencari nama tempat.

| | |
|---|---|
| APK release | [`Aplikasi_Release.apk` di Google Drive](https://drive.google.com/file/d/1VX2zhqhCG8lWpVx8BfMI5tcd03mM2_Eb/view?usp=sharing) (lihat [Build APK](#build-apk-release)) |
| API layanan inti | https://fah.stei.site/api · dokumentasi https://fah.stei.site/api/docs |
| Paket Android | `id.ac.itb.s18224050.fah`, versi 1.0.0 |
| Laporan pengujian | [TESTING.md](TESTING.md) |

## Menjalankan (Expo Go)

Butuh Node.js 22.13+ (syarat `expo@58`: 22.13, 24.3, atau 26 ke atas) dan aplikasi **Expo Go** versi terbaru di HP. Expo Go
hanya mendukung SDK terbaru, saat ini SDK 58.

```bash
cd mobile
npm install
cp .env.example .env
npx expo start -c
```

Pindai QR code dengan Expo Go. Setelah mengubah `.env`, muat ulang penuh aplikasi (goyangkan HP → Reload).

| Variabel | Bawaan | Isi |
|---|---|---|
| `EXPO_PUBLIC_API_URL` | `https://fah.stei.site/api` | base URL layanan inti JamHijau |
| `EXPO_PUBLIC_PARKIRIN_URL` | `https://sebatskuy.stei.site/api` | base URL ParkirIn |
| `EXPO_PUBLIC_DINENDASH_URL` | `https://tandaihadir.stei.site/api` | base URL Dine-N-Dash |
| `EXPO_PUBLIC_NOMINATIM_URL` | `https://nominatim.openstreetmap.org` | base URL OpenStreetMap Nominatim |

Hanya variabel berawalan `EXPO_PUBLIC_` yang dibaca aplikasi, dan nilainya ikut tertanam di APK.
Karena itu tidak ada rahasia di `.env` aplikasi. API eksternal yang dipakai juga tidak memerlukan API key.

### Backend lokal

Jika server publik sedang mati, jalankan backend di laptop (`docker compose up -d --build`
di root repo). `docker-compose.yml` mem-bind gateway ke `127.0.0.1:8080`, jadi HP
**tidak** bisa menjangkaunya lewat IP laptop. Untuk uji di HP, buat file
`docker-compose.override.yml` di root repo (jangan di-commit) berisi:

```yaml
services:
  gateway:
    ports:
      - "8080:80"
```

lalu isi `EXPO_PUBLIC_API_URL=http://<IP-laptop>:8080/api` di `mobile/.env`.
HP dan laptop harus satu Wi-Fi.

## Akun demo

Email `demo@fah.stei.site`. Password tidak ditulis di repo; minta ke Anggota S.
Tanpa akun, pilih "Lanjut sebagai tamu" untuk memakai Cek Risiko dan Makan.

## Fitur dan layar

| Tab / layar | Isi | API | Login |
|---|---|---|---|
| Masuk, Daftar | form dengan validasi yang sama dengan auth-service | `POST /auth/login`, `POST /auth/register` | – |
| Cek Risiko (tab) | GPS + profil kesehatan → tingkat risiko per jam dan jam hijau terbaik 24 jam ke depan | `GET /risk` | tidak |
| Lokasi (tab) → Tambah Lokasi | daftar dan form lokasi tersimpan; **cari nama tempat** (Nominatim), GPS, atau isi koordinat manual | `/me/locations`, Nominatim | ya |
| Rencana (tab) → Rencana Baru | daftar dan form rencana aktivitas | `/me/plans` | ya |
| Detail Rencana | saran jam hijau, **parkir terdekat** (ParkirIn), **pengingat** | `/me/plans/{id}/recommendation`, ParkirIn | ya |
| Makan (tab) | **Makan Siang Aman** di kampus ITB (Dine-N-Dash + risiko JamHijau) | Dine-N-Dash, `GET /risk` | tidak |
| Profil (tab) → Tentang | `GET /auth/me`, profil kesehatan, keluar, status server | `/auth/me`, `/me/health-profile` | ya (Tentang: tidak) |

Tamu hanya bisa memakai Cek Risiko dan Makan; tab lain menampilkan ajakan masuk.
Token disimpan di `expo-secure-store` dan dicek ulang ke `GET /auth/me` saat aplikasi dibuka.

## Integrasi dengan kelompok lain

Integrasi berjalan di dalam aplikasi, tanpa layanan integrasi terpisah. Setiap layanan eksternal punya
adapter sendiri di `src/services/partners/` yang menerjemahkan formatnya ke model JamHijau, sehingga
layar tidak pernah membaca field mitra secara langsung. Kesepakatan tertulis dengan kedua kelompok
ada di [README utama](../README.md#integrasi-dengan-kelompok-lain).

| ID | Layanan | Endpoint | Adapter |
|---|---|---|---|
| EXT-01 | ParkirIn | `GET /public/availability` | `ParkirInAdapter.js` |
| EXT-02 | Dine-N-Dash | `GET /mobility/locations` | `DineNDashAdapter.js` |
| EXT-03 | Dine-N-Dash | `POST /meal-planning/recommendations` | `DineNDashAdapter.js` |
| EXT-04 | OpenStreetMap Nominatim | `GET /search` | `GeocodingAdapter.js` |

### ParkirIn: parkir terdekat di Detail Rencana

- Endpoint: `GET {PARKIRIN_URL}/public/availability?near={lat},{lon}&radiusKm=1`, tanpa autentikasi.
- Koordinat diambil dari lokasi tersimpan milik rencana (`GET /me/locations`).
- Aturan gabungan dengan tingkat risiko rencana:
  - ada jam KUNING/MERAH → disarankan zona dengan **jalan kaki terpendek** yang masih ada slot;
  - semua jam HIJAU → disarankan zona dengan **tarif termurah** yang masih ada slot;
  - semua zona penuh → tidak ada saran.
- Waktu jalan kaki dihitung dari `distanceKm` dengan kecepatan 4,5 km/jam.
- Batas ParkirIn 30 request/menit per IP tanpa key. Aplikasi tidak memakai API key (key di APK bisa dibongkar);
  satu request per layar dengan cache 60 detik masih jauh di bawah batas itu.
- Data ParkirIn masih data contoh di sekitar ITB/Dago. Di luar area itu daftarnya kosong.

### Dine-N-Dash: Makan Siang Aman

- Endpoint: `GET {DINENDASH_URL}/mobility/locations` (daftar gedung) dan
  `POST {DINENDASH_URL}/meal-planning/recommendations` (warung yang sempat dikunjungi sebelum kelas).
- Bersamaan dengan itu aplikasi memanggil `GET /risk` di ITB Ganesha (-6.8915, 107.6107) dengan
  profil kesehatan pengguna (tamu: `umum`).
- Untuk setiap warung, tingkat risiko = tingkat **terburuk** di jam-jam saat berjalan kaki
  pergi dan pulang, beserta penyebabnya (UV, kualitas udara, panas) dan saran.
- "Pilihan teraman" = tingkat terendah, lalu jalan kaki terpendek. Kalau semua HIJAU,
  urutan dari Dine-N-Dash (sisa waktu terbanyak) dipertahankan.
- Jam Dine-N-Dash (`HH:MM` tanpa zona) dianggap WIB hari ini. Jam yang tidak ada di prakiraan
  diberi tingkat "tidak diketahui", tidak ditebak.

### OpenStreetMap Nominatim: cari nama tempat di Tambah Lokasi

- Endpoint: `GET {NOMINATIM_URL}/search?format=jsonv2&limit=5&countrycodes=id&q=`, tanpa API key.
- Mengikuti kebijakan Nominatim: dipanggil hanya saat tombol Cari ditekan (bukan per ketikan),
  jeda minimal 1,1 detik antar permintaan, User-Agent aplikasi, cache 10 menit, dan atribusi
  "Data lokasi © OpenStreetMap contributors" di layar.
- Hasil yang dipilih mengisi nama, latitude, dan longitude (4 desimal). GPS dan input manual tetap ada.

### Arah sebaliknya

ParkirIn memakai `GET /api/risk` JamHijau untuk kartu kualitas udara di Detail Zona mereka
(ISPU, UV, suhu). `GET /api/public/green-hours?lat=&lon=` (tanpa login) juga tersedia untuk
layar Info Kota.

### Penanganan kegagalan

| Kondisi | Kode | Yang tampil |
|---|---|---|
| Server mitra mati / tidak ada internet | `NETWORK_ERROR` | "Data X tidak tersedia: …" + Coba Lagi |
| Tidak menjawab dalam 10 detik | `TIMEOUT` | idem |
| 429 | `RATE_LIMITED` | idem |
| 5xx, termasuk 503 HTML dari gateway dan 530 tunnel Cloudflare | `UNAVAILABLE` | idem |
| 400/422 | `INVALID_REQUEST` | pesan validasi |
| JSON dengan bentuk lain, atau HTML dengan status 200 | `BAD_RESPONSE` | "Data X tidak tersedia" |
| Data kosong | – | kondisi kosong, bukan error |
| JamHijau gagal di layar Makan | – | warung tetap tampil, tingkat "tidak diketahui" |

Hasil ParkirIn di-cache 60 detik per titik, daftar lokasi Dine-N-Dash 5 menit, hasil pencarian
Nominatim 10 menit. Error tidak di-cache, jadi Coba Lagi selalu memanggil ulang.

## Pengingat

Di Detail Rencana, tombol "Ingatkan Saya" menjadwalkan notifikasi lokal (`expo-notifications`)
15 menit sebelum jam hijau rencana, atau sebelum jam mulai kalau tidak ada jam hijau. Kalau
waktunya kurang dari 15 menit lagi, notifikasi dijadwalkan 1 menit dari sekarang. Pengingat
bisa dibatalkan dan ikut terhapus saat rencananya dihapus. Aplikasi meminta izin notifikasi
saat tombol ditekan pertama kali.

## Build APK release

**Unduh APK:** [Aplikasi_Release.apk](https://drive.google.com/file/d/1VX2zhqhCG8lWpVx8BfMI5tcd03mM2_Eb/view?usp=sharing) (Google Drive, dapat dibuka siapa saja yang memiliki link)

| | |
|---|---|
| Versi | 1.0.0 (versionCode 1), paket `id.ac.itb.s18224050.fah` |
| Sumber | `main` commit `4524ea9` (termasuk PR #16), EAS Build profil `preview`, 9 Des 2026 |
| Ukuran | 80.266.283 byte |
| SHA-256 | `69d1c9397e9ef8a579704f33a995dfda2e65653ddf108142b376b09cb88a1b58` |

Build memakai EAS Build profil `preview` (`eas.json`): APK, distribusi internal,
`EXPO_PUBLIC_API_URL=https://fah.stei.site/api`.

```bash
cd mobile
npx eas-cli@latest login
npx eas-cli@latest build:configure
npx eas-cli@latest build -p android --profile preview
```

`build:configure` menambahkan `extra.eas.projectId` ke `app.json`; commit perubahan itu.
Setelah build selesai, unduh APK dari tautan yang diberikan EAS dan ganti namanya menjadi
`Aplikasi_Release.apk`.

Instalasi di HP Android: buka file APK, izinkan "Instal aplikasi tidak dikenal" untuk
aplikasi pembuka file, lalu Instal. Ikon JamHijau (jam dengan daun, hijau `#1B7A43`)
muncul di laci aplikasi.

## Struktur

```
App.js                          # SafeAreaProvider + AuthProvider + AppNavigator + handler notifikasi
app.json, eas.json              # konfigurasi Expo, ikon, splash, plugin, profil build
assets/                         # ikon, ikon adaptif Android, splash
src/
  navigation/AppNavigator.js    # stack (Masuk/Daftar atau Main + form/detail) + 5 tab
  context/AuthContext.js        # token, user, tamu, login/daftar/keluar, SecureStore
  services/
    ApiService.js               # request(): base URL, Bearer, timeout, format error bersama
    partners/partnerRequest.js  # request ke mitra: timeout, PartnerError, pesan ramah
    partners/ParkirInAdapter.js # ACL ParkirIn + aturan gabungan parkir
    partners/DineNDashAdapter.js# ACL Dine-N-Dash
    partners/GeocodingAdapter.js# cari nama tempat (OpenStreetMap Nominatim)
    mealSafety.js               # tingkat risiko perjalanan makan siang
    reminders.js                # jadwal dan pembatalan notifikasi lokal
  hooks/useForm.js, useApiData.js
  utils/validators.js, time.js, location.js, constants.js
  components/                   # Button, CustomInput, StateView, RiskBadge, NearbyParking, ReminderToggle, ...
  screens/                      # 11 layar
  theme/colors.js
__tests__/                      # Jest
```

## Testing

```bash
npm test
```

98 tes di 11 suite: validator, ApiService (fetch tiruan), komponen, ketiga adapter eksternal,
aturan gabungan, layar Makan Siang Aman, Tambah Lokasi, parkir terdekat, dan pengingat. Daftar kasus uji,
bug, dan temuan performa ada di [TESTING.md](TESTING.md).
