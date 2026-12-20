JAMHIJAU - LAYANAN INTEGRASI (TUGAS 3)
Kelompok fah (K02), Health & Wellbeing
II3160 Teknologi Sistem Terintegrasi x II3140 Pengembangan Aplikasi Web dan Mobile

Anggota
  Faiz Muhammad Sauqi   18224086   A - Backend & Bisnis
  Syafaq Jiwa Raharjo   18224050   B - Mobile Developer

Tautan
  Repositori        : https://github.com/faizsauqii/fah
  Layanan inti (STB): https://fah.stei.site/api      (dokumentasi: /api/docs)
  Layanan integrasi : aplikasi mobile JamHijau (APK release)
                      https://drive.google.com/file/d/1VX2zhqhCG8lWpVx8BfMI5tcd03mM2_Eb/view
  Video YouTube     : https://youtu.be/uZKvd7Y0TpY


1. RINGKASAN
------------
JamHijau menilai setiap jam menjadi HIJAU (aman), KUNING (waspada), atau MERAH
(hindari) untuk beraktivitas di luar ruangan, berdasarkan prakiraan kualitas
udara, indeks UV, dan cuaca (Open-Meteo) serta profil kesehatan pengguna.

Layanan integrasi menggabungkan penilaian risiko JamHijau dengan layanan dua
kelompok lain sehingga menghasilkan dua fungsi baru:

  a. Parkir terdekat sesuai risiko (ParkirIn, kelompok Sebatskuy)
     Di Detail Rencana, aplikasi menampilkan zona parkir di sekitar lokasi
     rencana. Jika rentang rencana memuat jam KUNING/MERAH, disarankan zona
     dengan jalan kaki terpendek yang masih ada slot; jika semua HIJAU,
     disarankan zona dengan tarif termurah yang masih ada slot.

  b. Makan Siang Aman (Dine-N-Dash, kelompok TandaiHadir)
     Di tab Makan, pengguna memilih asal, tujuan, jam siap, jam kelas, dan cara
     makan. Dine-N-Dash memberi daftar warung beserta waktu jalan, tunggu, dan
     makan. JamHijau menilai risiko pada jam-jam saat pengguna berjalan pergi
     dan pulang, lalu mengurutkan warung dari perjalanan yang paling aman,
     lengkap dengan penyebab dan saran.

Arah sebaliknya: ParkirIn memakai GET /api/risk JamHijau untuk kartu kualitas
udara di Detail Zona.


2. LOKASI DEPLOY
----------------
Sesuai brief Tugas 3 ("di server lain, program lokal, atau aplikasi mobile,
bukan STB"), layanan integrasi berjalan DI DALAM APLIKASI MOBILE, bukan di STB.
STB hanya menjalankan microservice inti (gateway, auth-service, core-service,
tunnel).

Alasan:
  - Data mitra hanya dipakai pengguna aplikasi, jadi tidak perlu server kedua.
  - Tidak menambah beban STB yang sumber dayanya terbatas (total 512 MB).
  - Kedua API mitra tidak memerlukan API key, sehingga tidak ada rahasia yang
    ikut tertanam di APK.

Kode integrasi: mobile/src/services/partners/
  partnerRequest.js     pemanggil HTTP bersama (timeout, pemetaan error)
  ParkirInAdapter.js    ACL ParkirIn  -> model ParkingOption
  DineNDashAdapter.js   ACL Dine-N-Dash -> model MealOption
  GeocodingAdapter.js   ACL OpenStreetMap Nominatim (cari nama tempat)
Logika gabungan: mobile/src/components/NearbyParking.js,
                 mobile/src/services/mealSafety.js


3. ARSITEKTUR
-------------
  [Aplikasi mobile JamHijau]
     |-- HTTPS, JWT Bearer --> https://fah.stei.site/api  (layanan inti, STB)
     |                           Cloudflare Tunnel -> Nginx -> auth / core
     |-- HTTPS --> https://sebatskuy.stei.site/api    (ParkirIn)
     |-- HTTPS --> https://tandaihadir.stei.site/api  (Dine-N-Dash)
     '-- HTTPS --> https://nominatim.openstreetmap.org (API publik)

  [ParkirIn] -- HTTPS --> https://fah.stei.site/api/risk


4. KONTRAK DENGAN KELOMPOK LAIN
-------------------------------
ParkirIn (Sebatskuy)
  Base URL   : https://sebatskuy.stei.site/api   (docs: /api/docs)
  Kami pakai : GET /public/availability?near={lat},{lng}&radiusKm=1
  Auth       : tidak perlu (key opsional tidak dipakai)
  Batas      : 30 permintaan/menit per IP; kami cache 60 detik per titik
  Mereka     : GET https://fah.stei.site/api/risk?lat=&lon=&profile=
  Kesepakatan: README ParkirIn bagian 9 dan README JamHijau bagian
               "Integrasi dengan kelompok lain"

Dine-N-Dash (TandaiHadir)
  Base URL   : https://tandaihadir.stei.site/api
  Kami pakai : GET  /mobility/locations                (cache 5 menit)
               POST /meal-planning/recommendations
               body: origin, destination, ready_time, class_start,
                     buffer_minutes, meal_mode, meal_duration_minutes
  Auth       : tidak perlu
  Kesepakatan: README JamHijau bagian "Integrasi dengan kelompok lain";
               README Dine-N-Dash bagian "Fitur" menyebut informasi area dari
               JamHijau sebagai informasi pendukung.

OpenStreetMap Nominatim (API publik)
  GET https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=id&q=
  Dipanggil hanya saat tombol Cari ditekan, maksimal 1 permintaan/detik,
  cache 10 menit, User-Agent aplikasi, atribusi "(c) OpenStreetMap
  contributors".


5. KETAHANAN TERHADAP GANGGUAN
------------------------------
  - Timeout 10 detik per panggilan (AbortController).
  - Error dibedakan: TIMEOUT, NETWORK_ERROR, UNAVAILABLE (5xx/530),
    RATE_LIMITED (429), BAD_RESPONSE (bukan JSON/format salah),
    DEPENDENCY_ERROR (server Dine-N-Dash gagal di layanan internalnya).
  - Pesan berbahasa Indonesia "Data <mitra> tidak tersedia: ..." + tombol
    Coba Lagi. Fitur lain (risiko, jam hijau, rencana) tetap berjalan.
  - Cache: ParkirIn 60 detik, lokasi Dine-N-Dash 5 menit, Nominatim 10 menit.
    Error tidak di-cache.
  - Sumber data mitra selalu ditampilkan di layar.
  - Teruji otomatis (Jest, mobile/__tests__/*Adapter-test.js) dan pada kejadian
    nyata: server Dine-N-Dash sempat 530 pada 9 Des 2026, dan rekomendasi
    warungnya masih gagal ("dependency error: HTTP 404" di server mereka) sampai
    uji terakhir 19 Des 2026, sedangkan daftar lokasinya berjalan. Aplikasi
    tidak crash dan menampilkan pesan yang jelas (TC-24 "Sebagian").


6. CARA MEMAKAI
---------------
Pengguna (APK):
  1. Unduh dan pasang APK dari tautan di atas (Android).
  2. Pakai "Lanjut sebagai tamu" untuk cek risiko, atau masuk dengan akun.
     Akun demo: demo@fah.stei.site (password diberikan terpisah, tidak ditulis
     di repositori).
  3. Parkir: tab Rencana -> buat/buka rencana -> Detail Rencana.
  4. Makan siang: tab Makan -> pilih asal, tujuan, jam -> Cari Warung.

Pengembang (Expo Go, Node.js 22.13+):
  cd mobile
  npm install
  cp .env.example .env
  npx expo start -c

Variabel (opsional, bawaan sudah benar):
  EXPO_PUBLIC_API_URL        https://fah.stei.site/api
  EXPO_PUBLIC_PARKIRIN_URL   https://sebatskuy.stei.site/api
  EXPO_PUBLIC_DINENDASH_URL  https://tandaihadir.stei.site/api
  EXPO_PUBLIC_NOMINATIM_URL  https://nominatim.openstreetmap.org

Kelompok lain yang ingin memakai API JamHijau: lihat README.md bagian
"Cara mendapat akses" (API key lewat GitHub Issue, X-API-Key).


7. BUKTI
--------
  - Laporan akhir: BAB IV (integrasi) dan BAB VI (TC-08 s.d. TC-19, TC-23,
    TC-24, TC-34, TC-35).
  - Tes otomatis: 218 tes lulus per 19 Des 2026 (mobile 98, core-service 104,
    auth-service 16). Jalankan dengan npm test di folder masing-masing.
