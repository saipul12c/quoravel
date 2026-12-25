# Audit Ekosistem Quoravel — PR #26

## Tujuan dan batas audit

Dokumen ini mencatat audit lanjutan setelah PR #25. Cakupan mencakup 128 paket implementasi, keluarga generator, 10 starter aplikasi, website/UI, serta integrasi dan pengujian. Audit ini menggabungkan inventaris repository, pembacaan source entrypoint dan alur starter, serta pemeriksaan statis. Temuan yang belum diuji secara runtime tetap ditandai sebagai temuan audit, bukan klaim bahwa seluruh skenario sudah tervalidasi.

Versi workspace dipertahankan pada `0.2.0-beta.3`.

## Inventaris dan cakupan tes

| Area | Hasil inventaris |
| --- | ---: |
| Paket implementasi di `packages/` | 128 |
| Paket creator/generator dan CLI installer `create-quoravel*` (termasuk paket inti) | 111 |
| Starter aplikasi | 10 |
| File source entrypoint `packages/*/src/index.ts` | 128 |
| Paket implementasi dengan tes di dalam folder paket (setelah PR #26) | 128 |
| Paket implementasi tanpa tes lokal | 0 |
| File tes di dalam folder paket (termasuk generator) | 160 |
| File tes di folder root `tests/` (kini dimasukkan ke Vitest) | 7 |
| File E2E Playwright | 3 |

**Catatan cakupan:** tidak adanya tes lokal tidak membuktikan paket tidak diuji sama sekali; beberapa perilaku dapat diuji dari suite integrasi atau suite root. Seluruh 128 paket implementasi kini memiliki setidaknya satu file tes lokal. Ini meningkatkan kemampuan validasi terisolasi, tetapi tidak berarti setiap API/edge case sudah tercakup; kualitas dan kedalaman tes tetap harus ditingkatkan secara bertahap.

### Starter dan UI

| Starter | Halaman UI yang terdaftar | Route file |
| --- | ---: | ---: |
| admin-app | 3 | 1 |
| api-app | 0 | 1 |
| auth-app | 3 | 1 |
| backend-app | 0 | 1 |
| blog-app | 5 | 1 |
| default-app | 2 | 1 |
| ecommerce-app | 6 | 1 |
| frontend-app | 1 | 1 |
| saas-app | 5 | 1 |
| telwincss-app | 1 | 1 |

Suite Playwright kini mencakup `default-app` (SSR, hydration, login/logout, form dan axe) serta matriks browser untuk delapan starter UI dan health/API smoke untuk `api-app`. Setiap website diuji dengan viewport mobile 390px, fokus keyboard awal, dan axe WCAG 2.2 A/AA (menolak pelanggaran serious/critical). Tes ini memperluas coverage runtime, tetapi belum menggantikan review manual semua halaman, state error/success, dan alur bisnis spesifik setiap starter.

Audit statis pada delapan stylesheet UI menemukan hanya `admin-app` yang memiliki breakpoint `@media` eksplisit, hanya `default-app` yang memiliki aturan `:focus-visible` eksplisit, dan belum ada stylesheet yang menangani `prefers-reduced-motion`. Ini belum membuktikan tampilan pasti rusak di mobile atau gagal aksesibilitas (browser masih memiliki perilaku default), tetapi menunjukkan standar responsive/focus/motion belum konsisten. Perlu pengujian viewport mobile dan keyboard pada semua starter UI, bukan hanya axe di default-app.

### Generator

Inventaris 111 paket creator/generator terdiri dari 1 umbrella creator (`create-quoravel`), 109 project generator `create-quoravel-*`, dan 1 CLI installer (`create-quoravel-cli`) yang menambahkan `@quoravel/cli` ke proyek yang sudah ada. Paket generator project menggunakan runner scaffold bersama. Paket preset memilih starter dan menyimpan metadata preset; keberadaan nama generator domain tertentu tidak otomatis berarti setiap generator mempunyai implementasi domain unik atau integrasi semua paket Quoravel. Audit lanjutan perlu membuktikan hasil scaffold setiap preset dengan clean install dan build, bukan hanya menguji entrypoint wrapper.

## Temuan yang sudah diperbaiki di PR #26

### 1. PostgreSQL placeholder query-builder salah indeks

Pada `@quoravel/query-builder`, nilai binding ditambahkan ke array sebelum placeholder dibuat, tetapi placeholder PostgreSQL dihitung sebagai `bindings.length + 1`. Akibatnya query PostgreSQL menghasilkan indeks satu langkah lebih besar daripada posisi binding. Contoh: binding pertama menghasilkan `$2`, bukan `$1`.

**Perbaikan:** indeks placeholder sekarang menggunakan panjang binding setelah nilai ditambahkan. Tes baru mencakup kombinasi `where`, `whereIn`, `limit`, dan `offset` untuk PostgreSQL, serta memastikan placeholder SQLite tetap `?`.

### 2. Data identity dapat dimutasi dari luar dan ID duplikat merusak indeks

`@quoravel/identity` sebelumnya mengembalikan object internal langsung dari `get()`, `findByEmail()`, `findByExternalId()`, `list()`, dan operasi update. Pemanggil dapat memodifikasi roles/externalIds tanpa melalui store. Selain itu, `add()` tidak menolak ID duplikat; menimpa record berdasarkan ID dapat meninggalkan indeks email yang menunjuk ke record yang salah. External identity yang sama juga dapat ditautkan ke beberapa pengguna.

**Perbaikan:** semua hasil baca/tulis sekarang berupa snapshot terpisah, input disalin saat disimpan, ID duplikat ditolak, dan external identity yang sudah dimiliki akun lain tidak dapat ditautkan ulang. Tes regresi mencakup mutasi snapshot, konflik ID, dan kepemilikan external identity.

### 3. AI memory mengembalikan referensi internal dan tidak memvalidasi opsi pencarian

`@quoravel/ai-memory` sebelumnya mengembalikan entry yang sama dengan object di penyimpanan melalui `add()`, `get()`, `all()`, dan `search()`. Pemanggil dapat mengubah konten, importance, atau metadata dan mengubah hasil pencarian berikutnya. Kapasitas juga menerima angka pecahan, sementara limit negatif dapat menghasilkan perilaku `slice()` yang tidak diharapkan.

**Perbaikan:** entry dan metadata sekarang disalin saat masuk/keluar store; capacity harus bilangan bulat positif; limit pencarian harus bilangan bulat non-negatif; dan minScore harus finite. Tes regresi mencakup mutasi input/output dan opsi invalid.

### 4. Rate limiter in-memory tidak membatasi jumlah bucket

`@quoravel/rate-limit` menyimpan bucket per key di `Map`, tetapi tidak pernah menghapus bucket yang sudah penuh kembali dan tidak memiliki batas jumlah key. Jika key berasal dari input yang dapat berubah-ubah (misalnya IP/identifier), proses dapat terus menambah entry dan menghabiskan memori.

**Perbaikan:** limiter kini memiliki `maxBuckets` dengan default 10.000, memvalidasi key dan kapasitas, membersihkan bucket yang sudah terisi penuh kembali, dan menolak key baru sementara bila kapasitas masih penuh. Tes mencakup batas kapasitas dan reclamation setelah bucket pulih.

### 5. Redaksi audit-log melewatkan object di dalam array

Fungsi redaksi `@quoravel/audit-log` sebelumnya hanya menelusuri object biasa dan melewati array. Metadata seperti `{ events: [{ accessToken: "..." }] }` dapat menyimpan token mentah ke audit log meskipun dokumentasi menyatakan redaksi rekursif.

Selain itu, hasil `record()`, sink, dan `query()` sebelumnya berbagi referensi object bertingkat dengan penyimpanan internal. Pemanggil dapat mengubah metadata atau actor dari entry yang sudah dicatat.

**Perbaikan:** redaksi sekarang berjalan rekursif pada array dan object. Entry yang dikembalikan, dikirim ke sink, dan dikembalikan oleh query menjadi snapshot terpisah. Tes regresi mencakup secret di dalam array bertingkat serta isolasi mutasi dari pemanggil dan sink.

### 6. Backend starter membuka endpoint mutasi tanpa autentikasi

`backend-app` sebelumnya mengizinkan `POST /api/posts` dan `DELETE /api/posts/:id` tanpa autentikasi, dan bootstrap server belum memasang body limit maupun security headers.

**Perbaikan:** endpoint mutasi sekarang menggunakan bearer token ketika dikonfigurasi; di production `API_WRITE_TOKEN` wajib tersedia dan server menolak startup bila kosong. Perbandingan token menggunakan digest SHA-256 dan `timingSafeEqual`. Seluruh endpoint mutasi (`POST`, `PUT`, `PATCH`, `DELETE`) juga mendapat rate limit dan bearer-token authentication, validasi ID, serta batas panjang judul/isi, sementara bootstrap memasang security headers dan body limit. README dan `.env.example` menjelaskan konfigurasi token. Development/test tetap mengizinkan mutasi tanpa token agar starter mudah dicoba.

### 7. Ecommerce starter menganggap checkout sebagai pembayaran berhasil

`ecommerce-app` sebelumnya membuat order dengan status `paid` langsung saat checkout, padahal alur tersebut hanya membuat order, menyimpan item, dan mengurangi stok; tidak ada payment intent, gateway, atau konfirmasi pembayaran.

**Perbaikan:** order baru sekarang berstatus `pending`. Halaman admin menyebut nilai total order, bukan pendapatan yang sudah diterima. README menjelaskan bahwa gateway pembayaran belum diintegrasikan.

### 8. File `.env` dibaca setelah konfigurasi starter dievaluasi

Pada beberapa starter, `server.ts` mengimpor konfigurasi yang membaca `process.env` di level modul sebelum `app.loadEnvironment()` dijalankan. Karena import ESM dievaluasi sebelum body server, nilai seperti `APP_NAME`, `APP_URL`, dan `APP_ENV` dari file `.env` tidak selalu masuk ke snapshot konfigurasi. `default-app` sudah memiliki bootstrap khusus, tetapi pola yang sama belum diterapkan konsisten ke starter lain.

**Perbaikan:** loader environment dipanggil di awal modul konfigurasi API, backend, frontend, admin, auth, blog, ecommerce, dan SaaS, serta di bootstrap Telwin CSS. Tes baru memastikan konfigurasi backend membaca nilai `.env` sebelum snapshot dibuat.

### 9. Tes starter di root sebelumnya tidak dijalankan oleh perintah test CI

Konfigurasi Vitest hanya memasukkan `packages/*/src/**/*.test.ts` dan `packages/*/test/**/*.test.ts`. Empat file tes di folder root `tests/` (starter auth, database config, security, dan static files) tidak cocok dengan pola tersebut. Akibatnya, tes starter yang tampak ada tidak dijalankan oleh `pnpm test`.

**Perbaikan:** pola include Vitest sekarang juga memasukkan `tests/**/*.test.ts`, termasuk tes baru untuk backend bearer-token dan urutan pemuatan `.env`. CI terbaru akan menjadi verifikasi bahwa seluruh tes root dapat dijalankan.

### 10. Banyak generator domain saat ini hanya menghasilkan starter generik plus metadata preset

Pemeriksaan beberapa wrapper representatif (CRM, Clinic, AI Agent, Multi-tenant, Restaurant, Dashboard Analytics, Portfolio, Quiz, ETL, dan Whiteboard) menunjukkan bahwa wrapper tersebut memilih `default-app` sebagai template dan menambahkan metadata preset berisi deskripsi/daftar fitur. Mereka belum menghasilkan modul domain sesuai daftar fitur tersebut. Contohnya, generator Clinic belum otomatis menghasilkan alur pasien/antrean/resep, dan generator CRM belum otomatis menghasilkan pipeline penjualan.

**Dampak:** nama generator dan daftar fitur dapat memberi kesan bahwa aplikasi domain sudah lengkap, padahal hasilnya masih berupa aplikasi generik dengan label/metadata. Ini adalah gap produk yang harus ditutup dengan starter domain nyata atau dengan dokumentasi/penamaan yang secara eksplisit menyebutnya sebagai blueprint/preset eksperimental.

**Perbaikan transparansi:** hasil scaffold sekarang menulis `implementationStatus` ke `quoravel.preset.json` dan memberi penjelasan eksplisit di README hasil generate: `preset-metadata-only` untuk starter generik, `starter-backed` untuk template domain yang tersedia, dan `stack-template-only` ketika flag frontend/backend mengganti template. Tes scaffold memastikan status tersebut.

### 11. Coverage gate sebelumnya mengecualikan entrypoint implementasi paket

Konfigurasi coverage Vitest sebelumnya mengecualikan semua file `**/index.ts`. Padahal inventaris menemukan 128 entrypoint `packages/*/src/index.ts`, dan banyak paket menempatkan implementasi utamanya langsung di file tersebut (bukan hanya barrel export). Akibatnya, threshold 75% tidak mengukur bagian penting dari source package.

**Perbaikan:** pengecualian `**/index.ts` dihapus. Tes tetap mengecualikan file test dan deklarasi types. Setelah tes lokal seluruh paket ditambahkan, run CI pada head `204485e` mengukur coverage **82,65% statements/lines, 81,37% branches, dan 79,92% functions**. Gate CI dinaikkan dari baseline sementara 40% menjadi **80% untuk lines dan statements**. Angka ini adalah hasil suite saat ini, bukan jaminan seluruh API dan edge case sudah tercakup.

## Batas kemampuan yang harus tetap dinyatakan dengan jujur

- `queue` menyediakan driver in-memory dan kontrak driver; bukan worker durable lintas proses dengan recovery/locking.
- `audit-log`, `ai-memory`, `secrets`, `sso`, dan beberapa registry lain memiliki penyimpanan in-memory bawaan; aplikasi perlu adapter persisten untuk penggunaan lintas proses.
- `passkeys` menyediakan pembangun opsi, challenge, registry credential, dan pemeriksaan counter; tidak memverifikasi signature/attestation WebAuthn.
- `database-replication` memilih koneksi primary/replica dan strategi baca; bukan transport replikasi database, consensus, atau failover otomatis.
- `payments` memiliki memory provider untuk development/test; bukan integrasi payment gateway.
- `ai-core` menyediakan kontrak provider dan routing model; tidak membundel vendor SDK/provider AI.
- `sso`, OAuth, dan OIDC menyediakan primitives/registry/normalisasi; bukan otomatis stack protokol lengkap tanpa adapter dan verifikasi kriptografis yang sesuai.

Batasan di atas bukan otomatis bug apabila kontrak dan dokumentasi menyatakannya secara jelas.

## Pekerjaan audit lanjutan

- [x] Menambah release smoke yang mem-pack, meng-install, dan menjalankan 109 project generator/preset serta menguji CLI installer secara terpisah; setiap hasil diperiksa untuk workspace protocol, versi dependensi internal, serta status implementasi preset.
- [x] Menambah E2E browser untuk delapan website UI dan API health/list endpoint; cakupan mencakup mobile viewport, keyboard focus, dan axe WCAG 2.2 A/AA.
- [ ] Meninjau setiap starter UI untuk link mati, form action, status error/success, responsive layout, dan aksesibilitas.
- [ ] Memeriksa kompatibilitas dependensi dan integrasi antarpaket di luar entrypoint dasar.
- [x] Menyediakan setidaknya satu file tes lokal untuk seluruh 128 paket implementasi; pendalaman edge case dan tes integrasi spesifik tetap dilanjutkan berdasarkan risiko.
- [x] Menjalankan seluruh quality gates pada head `204485e`; seluruh 9 job CI berhasil. Run berikutnya tetap wajib setelah ada perubahan kode.

## Status validasi

Run CI `51607408267` pada head `204485eaf4269d69934bff0ed1fed5bdaa4f485f` selesai dengan **9/9 job success**. Linux Node 22 melaporkan **168 test files: 167 passed, 1 skipped; 613 tests: 612 passed, 1 skipped**. Job coverage melaporkan **82,65% statements/lines, 81,37% branches, dan 79,92% functions**. E2E Playwright + axe melaporkan **30 passed**, termasuk starter UI pada Chromium dan Firefox. Build, package integrity (publint/types/npm pack), clean-install release smoke, ORM integration PostgreSQL 14, serta matriks Linux Node 20/22 dan Windows Node 22 semuanya berhasil. Peringatan kompatibilitas CJS/ESM dari AreTheTypesWrong tercatat sebagai ignored per resolution, bukan kegagalan job. Karena coverage aktual telah melewati 80%, gate dinaikkan menjadi 80% untuk lines/statements agar baseline tidak terlalu longgar. Validasi ini berlaku untuk SHA tersebut; setiap commit lanjutan memicu pemeriksaan ulang.

### 12. Urutan pemuatan environment belum seragam pada entrypoint starter

Sebagian server starter mengimpor konfigurasi yang membaca `process.env` pada level modul sebelum `app.loadEnvironment()` dipanggil. Pada proses Node ESM, dependency statis dievaluasi sebelum body modul, sehingga pemanggilan `loadEnvironment()` di tengah `server.ts` dapat terlambat untuk konfigurasi yang sudah ter-import.

**Perbaikan:** menambahkan `bootstrap.ts` dan menjadikannya import pertama pada entrypoint admin, auth, blog, ecommerce, SaaS, API, frontend, dan backend. Starter default sudah memiliki pola tersebut; Telwin CSS memuat environment secara eksplisit sebelum membaca environment saat runtime. Tes arsitektur memeriksa urutan bootstrap untuk delapan starter tersebut. Tes tambahan memeriksa seluruh 10 manifest starter untuk versi yang selaras, dependensi internal workspace yang tersedia, dan script `dev`/`build`/`start`.

### 13. API starter belum memiliki perlindungan HTTP global dan mencetak token demo di production

`api-app` sebelumnya tidak memasang `securityHeaders` atau `bodyLimit` pada HTTP kernel dan mencetak teks token demo saat server mulai, termasuk pada environment production. Endpoint mutasi sudah memerlukan token, tetapi belum memiliki rate limit.

**Perbaikan:** memasang security headers dan body limit global, rate limit pada endpoint mutasi, dan hanya menampilkan petunjuk token demo di development/test. Token demo tetap hanya dibuat oleh migrasi non-production.

### 14. Template CLI melaporkan versi health endpoint yang usang

Template yang disalin oleh `quora new` masih menetapkan versi health endpoint `0.1.0-beta.1`, sementara workspace sekarang `0.2.0-beta.3` dan template sudah membaca manifest proyek.

**Perbaikan:** health endpoint template sekarang menggunakan versi dari `package.json` hasil scaffold.

### 15. Baseline aksesibilitas stylesheet starter belum konsisten

Sebagian besar stylesheet starter belum memiliki indikator `:focus-visible`, dukungan `prefers-reduced-motion`, atau aturan layout pada viewport sempit. Ini bukan bukti otomatis bahwa seluruh halaman gagal WCAG, tetapi membuat pengalaman keyboard dan pengurangan animasi tidak konsisten.

**Perbaikan:** menambahkan indikator fokus keyboard, aturan reduced-motion, dan baseline responsive pada delapan stylesheet yang memang disediakan starter UI. Tes regresi memeriksa ketiga kontrak CSS tersebut. Pemeriksaan visual/browser lintas semua starter tetap menjadi pekerjaan lanjutan; baseline CSS ini bukan pengganti audit axe dan uji keyboard per halaman.
### 16. Generator belum diverifikasi sebagai artefak distribusi satu per satu

Sebelumnya clean-install smoke hanya mem-pack umbrella creator dan CLI, sehingga project generator dan CLI installer belum diverifikasi satu per satu sebagai artefak distribusi.

**Perbaikan pengujian:** `scripts/release-smoke.mjs` kini mem-pack 109 project generator, memasangnya bersama paket runtime pada consumer sementara, menjalankan setiap executable, lalu memeriksa manifest hasil scaffold, versi dependensi internal, tidak adanya `workspace:*`, serta metadata dan penjelasan status implementasi preset. `create-quoravel-cli` diuji terpisah untuk memastikan ia menambahkan dependency `@quoravel/cli` dan script CLI tanpa menganggapnya sebagai generator aplikasi. `scripts/sync-template.mjs` dioptimalkan agar proses prepack hanya menyalin template yang dimiliki paket terkait, bukan mengulang penyalinan seluruh starter pada setiap paket.

### 17. Website starter selain default-app belum memiliki browser regression matrix

Sebelumnya Playwright hanya menjalankan aplikasi default. CSS baseline lintas starter belum membuktikan server setiap starter bisa boot atau halaman awalnya bisa digunakan dengan keyboard dan bebas pelanggaran aksesibilitas serius.

**Perbaikan pengujian:** `e2e/starters.spec.ts` menjalankan server hasil build pada delapan starter UI, melakukan migrasi SQLite terisolasi bila diperlukan, menguji health, membuka halaman utama pada browser, menguji fokus keyboard pada viewport 390px, dan menjalankan axe WCAG 2.2 A/AA. `api-app` mendapat smoke test health dan daftar post. Temuan runtime dari job E2E terbaru harus ditindaklanjuti; tes ini belum menggantikan audit manual seluruh halaman dan seluruh state bisnis.

### 18. SecretStore membocorkan referensi ke data secret internal

`SecretStore.set()` sebelumnya mengembalikan object versi yang sama dengan object yang disimpan, sedangkan `list()` mengembalikan record dan array versi internal. Pemanggil dapat mengganti value, menyisipkan versi palsu, atau mengubah metadata tanpa memanggil API store.

**Perbaikan:** hasil `set()` kini berupa salinan dan `list()` mengembalikan snapshot record/versi yang terpisah. Tes regresi memastikan perubahan hasil baca tidak mengubah nilai internal.

### 19. QuotaManager menerima nilai release yang dapat menaikkan pemakaian

`release()` sebelumnya tidak memvalidasi `amount`; nilai negatif justru menambah `used`, sehingga pemanggil dapat melewati batas kuota. `canConsume()` juga menerima amount invalid, sementara konfigurasi limit/window tidak menolak NaN atau window tak finite.

**Perbaikan:** validasi jumlah konsumsi, pelepasan, dan pemeriksaan kuota memakai bilangan bulat positif yang aman; resource wajib bernama; limit menolak NaN/negatif dan window harus finite positif. Nilai `Infinity` tetap diizinkan untuk kuota tanpa batas yang memang disengaja.

### 20. Token verifier tidak memvalidasi algoritma header dan tipe claims dari input tak tepercaya

`verifyToken()` sebelumnya memverifikasi signature terhadap segmen header tetapi tidak memastikan header menyatakan `HS256`/`JWT`, dan payload JSON dicast ke tipe TypeScript tanpa validasi runtime atas `exp`, `iat`, `iss`, dan `aud`. `createToken()` juga menerima TTL non-finite atau negatif.

**Perbaikan:** verifier kini menolak header yang bukan HS256 JWT, claims dengan tipe invalid, serta waktu/clock-skew invalid; pembuatan token menolak TTL negatif/non-finite dan waktu non-finite. Regression test mencakup signature, expiry, issuer, audience, dan opsi pembuatan token.

### 21. HttpRequest.with() menggunakan ulang stream body request asli

`HttpRequest.with()` sebelumnya meneruskan `request.body` langsung ke `new Request()`. Ini berisiko memakai stream asli yang sudah terkunci/terganggu dan tidak menyediakan opsi `duplex` yang diwajibkan Node Fetch saat stream body diteruskan.

**Perbaikan:** body sekarang diambil dari `request.clone()` dan `duplex: 'half'` dipasang saat body berupa `ReadableStream`. Tes memverifikasi override method/URL tanpa mengubah request asli dan tetap dapat membaca body.

### 22. FeatureFlags membagikan snapshot internal ke callback

`FeatureFlags.define()` menyimpan snapshot lalu mengirim object yang sama ke `onChange`. Callback dapat memodifikasi `enabled`, `rollout`, atau `value` tanpa melalui API; nilai rollout `NaN` juga lolos clamp dan membuat flag selalu false.

**Perbaikan:** callback menerima salinan snapshot, key wajib tidak kosong, dan rollout harus finite sebelum dibatasi ke rentang 0–100. Tes mencakup isolasi callback/hasil baca, bucket deterministik, dan input invalid.

### 23. Retry menerima jumlah percobaan dan delay yang tidak valid

`retry()` sebelumnya menormalkan attempts dengan `Math.max`, sehingga nilai pecahan/NaN dapat membuat loop tidak berjalan seperti yang diharapkan. `computeDelay()` dan override dari `shouldRetry` juga dapat menghasilkan delay negatif atau non-finite.

**Perbaikan:** attempts harus bilangan bulat positif yang aman; baseDelay/maxDelay harus finite non-negatif; factor harus finite positif; attempt dan override delay divalidasi. Tes memakai sleep injection sehingga tidak menunggu waktu nyata.

### 24. CSV menerima delimiter yang tidak dapat diparse secara konsisten

Parser membandingkan satu karakter per iterasi, tetapi opsi delimiter sebelumnya menerima string multi-karakter, quote, atau newline sehingga hasil parse/serialize tidak konsisten.

**Perbaikan:** parser dan serializer kini memakai validator bersama yang mensyaratkan delimiter tepat satu karakter selain quote/newline. Tes mencakup BOM, CRLF, multiline, escaped quote, custom delimiter, dan input invalid.

### 25. Compression melewatkan header Vary pada response 204/304

`compressResponse()` mengembalikan response asli untuk status 204/304 sebelum mengaplikasikan header `Vary: accept-encoding`, sehingga cache dapat memperlakukan response bodyless berbeda dari response yang dinegosiasikan encoding-nya.

**Perbaikan:** response 204/304 kini dibuat ulang tanpa body tetapi mempertahankan status/statusText dan header `Vary`. Tes mencakup negosiasi encoding, threshold, encoder pluggable, dan response bodyless.

### 26. ConsentLedger mengekspos referensi catatan persetujuan

`ConsentLedger.grant()`/`revoke()` sebelumnya mengembalikan object yang disimpan, dan `history()` mengembalikan referensi record internal. Pemanggil dapat mengubah riwayat consent tanpa memanggil API ledger.

**Perbaikan:** hasil mutasi dan riwayat kini berupa snapshot; subject dan purpose wajib terisi. Tes memverifikasi perubahan snapshot tidak mengubah status consent yang tersimpan.

### 27. PolicyEngine menyimpan rule dan array input tanpa snapshot

`PolicyEngine.add()` sebelumnya menyimpan referensi rule, `actions`, dan `resources` dari pemanggil; `rulesFor()` juga mengembalikan rule internal. Perubahan array setelah registrasi dapat mengubah keputusan otorisasi tanpa melewati API engine.

**Perbaikan:** rule dan array disalin ketika didaftarkan dan saat dikembalikan; ID, effect, daftar action/resource, dan priority divalidasi. Tes mencakup default-deny, prioritas, wildcard, konflik ID, serta isolasi snapshot.

### 28. SubscriptionManager mengembalikan record langganan internal

`start()`, `get()`, `cancel()`, `renew()`, dan `refresh()` sebelumnya dapat mengembalikan object yang sama dengan penyimpanan internal. Pemanggil dapat mengubah status atau customerId langganan tanpa menjalankan transisi lifecycle.

**Perbaikan:** penyimpanan dan semua hasil operasi kini memakai salinan record. Tes mencakup lifecycle trial/renew/cancel/expiry dan isolasi mutasi hasil baca.

### 29. TransactionManager menerima jumlah retry yang tidak valid

`TransactionManager.run()` sebelumnya menormalisasi `attempts` dengan `Math.max(1, value)`. Nilai pecahan/NaN dapat menghasilkan jumlah loop yang tidak sesuai kontrak dan bahkan gagal tanpa menjalankan transaksi.

**Perbaikan:** jumlah percobaan wajib bilangan bulat positif yang aman dan divalidasi sebelum driver membuka transaksi. Tes mencakup commit, rollback, retry callback, savepoint, serta nilai attempts invalid.
### 30. InvoiceBuilder menyimpan referensi Money dari pemanggil

`InvoiceBuilder.addLine()` sebelumnya menyimpan object `Money` dari pemanggil secara langsung, dan `build()` hanya menyalin array baris secara dangkal. Mutasi nilai harga setelah penambahan baris atau setelah invoice dibuat dapat membuat total dan rincian invoice tidak konsisten.

**Perbaikan:** nilai `Money` disalin saat baris ditambahkan dan setiap line/unitPrice disalin kembali saat invoice dibangun. Tes mencakup aritmetika minor-unit, currency mismatch, quantity invalid, due date, overdue, dan isolasi snapshot.
### 31. AlertManager membagikan metadata bertingkat melalui snapshot

`AlertManager.raise()` dan `list()` sebelumnya hanya menyalin object metadata secara dangkal. Pemanggil atau listener dapat memodifikasi array/object bersarang dan mengubah data alert yang disimpan.

**Perbaikan:** metadata plain object, array, dan Date kini disalin rekursif saat disimpan maupun saat snapshot dikembalikan. Tes memastikan mutasi input, hasil `raise()`, dan snapshot listener tidak memengaruhi data internal.

### 32. Inventaris creator mengelompokkan CLI installer sebagai project generator

`create-quoravel-cli` bukan generator aplikasi: executable-nya menambahkan `@quoravel/cli` ke proyek yang sudah ada. Mengujinya seperti generator akan salah mengharapkan folder scaffold dan dependency `create-quoravel`.

**Perbaikan:** matriks inventaris membedakan 109 project generator dari 1 CLI installer. Release smoke menjalankan 109 generator dan memverifikasi perilaku installer secara terpisah.
### 33. Queue mengekspos payload dan daftar failed job yang dapat dimutasi

`Queue.push()` dan `MemoryQueueDriver` sebelumnya menyimpan referensi payload dari pemanggil. `failedJobs()` juga mengembalikan array internal, sehingga pemanggil dapat mengubah data job yang akan di-retry.

**Perbaikan:** payload plain object/array/Date disalin saat enqueue, saat diberikan ke handler, saat disimpan sebagai failed job, dan saat failed job dibaca atau di-retry. Snapshot job tidak lagi membocorkan object internal.

### 34. Cache dan queue belum memiliki regression suite lokal

`@quoravel/cache` dan `@quoravel/queue` memiliki perilaku waktu dan state yang penting tetapi belum memiliki tes lokal.

**Perbaikan pengujian:** tes cache mencakup TTL boundary, prefix isolation, remember/refresh, dan cleanup `forgetAfter`; tes queue mencakup delayed job, retry, failed jobs, payload isolation, validation, dan bounded processing.

### 35. Logger menyimpan referensi context dari pemanggil

`Logger` sebelumnya menyimpan object `options.context` langsung. Mutasi context oleh pemanggil setelah logger dibuat dapat mengubah data log berikutnya tanpa melalui API logger.

**Perbaikan:** binding context plain object/array/Date kini disalin rekursif saat logger dibuat. Tes mencakup redaction, level filtering, child context, JSON/pretty formatting, dan named channel cache.
### 36. Menutup gap tes lokal pada paket implementasi

Audit ulang tree repository menemukan 71 paket implementasi yang belum memiliki file tes lokal (lebih akurat daripada estimasi 79/69 pada inventaris terdahulu). PR ini menambahkan `src/index.test.ts` untuk seluruh 71 paket tersebut, sehingga seluruh 128 paket implementasi kini memiliki tes lokal. Tes baru mencakup perilaku inti, validasi input, lifecycle, routing, serialisasi, dan kasus gagal sesuai kontrak paket.

**Batas klaim:** keberadaan tes lokal bukan bukti bahwa semua fitur paket telah tercakup. Seluruh tes baru harus tetap melewati lint, typecheck, test suite lintas OS/Node, coverage, package integrity, dan build. Tes yang membutuhkan DOM, database nyata, atau layanan eksternal tetap memerlukan integration/E2E khusus.

### Catatan kompatibilitas modul

Pemeriksaan `attw` saat ini memakai profil `esm-only`. Karena itu, hasil hijau membuktikan resolusi ESM dan bundler yang diuji, tetapi **bukan** dukungan CommonJS. Log menunjukkan jalur `node16 (from CJS)` sengaja diabaikan dan menghasilkan peringatan `CJSResolvesToESM` pada paket ESM-only; ini bukan kegagalan CI, tetapi batas kompatibilitas yang harus dinyatakan dengan jelas. Sebelum menjanjikan dukungan `require()` kepada konsumen, perlu keputusan arsitektur: tetap ESM-only dan dokumentasikan, atau sediakan build CJS dual-package beserta pengujian runtime `require()` nyata. Jangan sekadar menghapus pengecualian profil tanpa menyiapkan output CJS.

### 37. Instalasi workspace memunculkan peringatan executable CLI belum tersedia

Log CI sebelumnya menunjukkan pnpm install mencoba membuat symlink executable quora ke packages/cli/dist/bin.js sebelum proses build menghasilkan file tersebut. Akibatnya, instalasi workspace tetap berhasil tetapi menghasilkan peringatan Failed to create bin ... ENOENT berulang pada seluruh starter. Setup pnpm juga sempat memasang versi terbaru lalu menurunkannya ke versi workspace, sehingga memunculkan peringatan layout PNPM_HOME.

**Perbaikan:** executable publik quora sekarang menunjuk ke wrapper sumber stabil packages/cli/bin/quora.js, yang meneruskan eksekusi ke hasil build dist/bin.js. Wrapper ikut dimasukkan ke tarball npm, sehingga pnpm dapat membuat symlink sejak tahap install tanpa menunggu build. Workflow CI mem-pin pnpm 9.15.4 langsung pada action setup dan mengatur default branch Git runner agar tidak menampilkan hint inisialisasi branch.

### 38. Kompatibilitas ESM, CommonJS native interop, dan resolver legacy
Quoravel tetap menerbitkan source ESM (bukan dua artefak ESM+CJS terpisah). Namun, delapan paket runtime inti kini menambahkan export condition `module-sync` yang menunjuk ke entrypoint ESM yang sama. Pada Node.js **20.19+** dan **22.12+**, `require(esm)` tersedia secara default selama seluruh graph modul sinkron (tanpa top-level await). Karena itu, ini adalah **native CommonJS-to-ESM interoperability**, bukan build dual-package CJS yang kompatibel dengan semua versi Node.

Release smoke menjalankan consumer file berekstensi `.cjs` dan memanggil `require()` serta `await import()` pada sembilan specifier: `@quoravel/contracts`, `@quoravel/core`, `@quoravel/http`, `@quoravel/ui`, `@quoravel/orm`, `@quoravel/security`, `@quoravel/bridge`, `@quoravel/bridge/server`, dan `@quoravel/cli`. Job release smoke pada head audit berhasil, sehingga jalur tersebut terbukti pada versi Node runner yang dipakai job itu. Ini belum membuktikan bahwa seluruh 128 paket implementasi mempunyai kontrak `require()` yang sama.

**Peringatan attw tidak disembunyikan:** `pnpm check:types` masih menjalankan profil `esm-only`, yang secara eksplisit mengabaikan resolver Node 10 dan Node 16 CJS. Log tetap menampilkan diagnostik `CJSResolvesToESM` untuk resolver Node 16 dan `NoResolution` untuk subpath bridge pada resolver Node 10. Kedua resolver itu berada di luar rentang engine proyek (`node >=20`) dan tidak memahami kondisi `module-sync` modern; status ignored bukan bukti bahwa resolver tersebut lulus. Sebaliknya, bukti dukungan CommonJS yang relevan saat ini adalah tes runtime `require()` di atas pada Node yang mendukung `require(esm)`.

**Batas klaim:** jangan menyebut Quoravel sebagai dual-package CJS. Konsumen CommonJS pada Node 20 sebelum 20.19 atau Node 22 sebelum 22.12 harus memakai dynamic `import()`. Dukungan native `require()` juga mensyaratkan tidak ada top-level await pada entrypoint maupun dependency graph. Perluasan tes `require()` ke seluruh paket implementasi masih menjadi tindak lanjut audit.

### 39. Inventaris CI harus menyatakan cakupan paket secara eksplisit

Jumlah 9 pada GitHub Actions adalah jumlah job, bukan jumlah paket. Audit tree pada PR ini menemukan 239 direktori paket: 128 paket implementasi dan 111 paket generator/installer (termasuk create-quoravel umbrella dan create-quoravel-cli). Selain itu terdapat 10 starter aplikasi.

Job quality menjalankan lint, typecheck, dependency-cycle/version checks, dan Vitest pada workspace. Package integrity menjalankan publint, AreTheTypesWrong untuk scope @quoravel, dan npm pack dry-run pada paket workspace. Build menjalankan build rekursif workspace. Release smoke mem-pack dan memasang 10 paket inti yang dibutuhkan, menjalankan 109 preset generator, menguji umbrella scaffold serta CLI installer, dan menjalankan aplikasi hasil scaffold. E2E memeriksa 8 starter UI dengan Playwright/axe dan 2 starter API/backend melalui endpoint health/data. Tes lokal tersedia pada seluruh 128 paket implementasi.

**Penguatan CI:** ditambahkan scripts/check-ecosystem-inventory.mjs dan job quality menjalankan pnpm check:ecosystem. Pemeriksaan ini akan gagal bila jumlah paket implementasi (128), generator/installer (111), starter (10), keberadaan tes lokal setiap paket implementasi, executable generator, atau pencantuman starter di matriks E2E berubah tanpa pembaruan audit yang disengaja.
### 40. pnpm action self-updater masih memunculkan warning PNPM_HOME

Log job package-integrity membuktikan bahwa pin version: 9.15.4 saja belum cukup: pnpm/action-setup@v6 sempat menginstal pnpm 11, lalu menjalankan self-update ke pnpm 9 dan mengeluarkan warning layout PNPM_HOME. Penyebabnya adalah mode installer non-standalone yang memakai mekanisme self-installer.

**Percobaan pertama:** seluruh tujuh pemanggilan pnpm/action-setup diubah ke standalone: true, tetapi log berikutnya tetap menunjukkan self-installer memasang pnpm 11 lalu melakukan downgrade dan tetap mengeluarkan warning. Perubahan tersebut tidak menyelesaikan akar masalah, sehingga tidak dipertahankan.

**Perbaikan lanjutan:** workflow kini memasang versi pnpm yang dipatok langsung dengan npm global setelah actions/setup-node, tanpa pnpm/action-setup dan tanpa PNPM_HOME yang dikelola action tersebut. Node 20 tetap mendapat node-gyp 11.5.0 untuk fallback kompilasi argon2. Keberhasilan harus dikonfirmasi dari log run terbaru; perubahan konfigurasi saja belum dianggap bukti warning hilang.
### 41. Node 20 membutuhkan node-gyp untuk fallback native argon2

Pada run validasi terbaru, instalasi Node 20.20.2 gagal ketika argon2 0.45.3 tidak menemukan binary prebuild yang cocok dan beralih ke kompilasi native. Proses fallback memanggil executable node-gyp, tetapi executable tersebut tidak tersedia di PATH runner. Ini berbeda dari kegagalan kode Quoravel.

**Perbaikan CI:** quality matrix memasang node-gyp 11.5.0 secara global hanya pada varian Node 20 sebelum pnpm install. Runner Ubuntu menyediakan toolchain native yang diperlukan. Perubahan ini harus dibuktikan dengan install Node 20 berikutnya; kegagalan sebelumnya tetap dicatat sebagai kegagalan nyata, bukan diabaikan.

### 42. Verifikasi runtime CommonJS dan status peringatan resolver
Run CI `51689071599` pada head `6f39acbef0f5df4b2aa6d041e0a42c6f0262f8a9` selesai dengan 9/9 job sukses. Log package-integrity memperlihatkan bahwa `publint`, `attw`, dan `npm pack --dry-run` selesai tanpa menggagalkan job. Log attw tetap memuat diagnostik `CJSResolvesToESM` yang diabaikan untuk Node 16 CJS dan `NoResolution` yang diabaikan untuk resolver Node 10 pada `@quoravel/bridge/server`; ini dicatat sebagai batas resolver legacy, bukan dianggap hilang.

Release smoke menjalankan file consumer `.cjs` terhadap sembilan entrypoint paket inti dengan `require()` dan `import()`, lalu berhasil menyelesaikan clean install, scaffold, build, migrasi, health endpoint, login, dan SSR. Log menunjukkan satu warning eksternal npm tentang dependency transitif deprecated `prebuild-install@7.1.3`; warning tersebut berasal dari dependency native dan bukan warning pnpm setup. Perlu evaluasi dependency upstream terpisah, bukan menyamarkan outputnya.

**Status:** CI 9/9 hijau pada head tersebut. Pengujian runtime `require()` untuk sembilan entrypoint inti lulus. Peringatan resolver Node 10/16 masih terlihat dan didokumentasikan; coverage CommonJS untuk seluruh 128 paket belum diklaim selesai.


### 43. Perluasan consumer CommonJS ke seluruh entrypoint publik

Perubahan terbaru pada \`scripts/release-smoke.mjs\` menghapus daftar sembilan specifier yang ditulis manual. Setelah seluruh artefak paket di-pack, script membaca manifest paket runtime yang benar-benar dipublikasikan, mengabaikan generator/private package dan target tipe-only, lalu membentuk daftar root/subpath JavaScript yang dideklarasikan melalui \`exports\` (atau \`main/module\`). Consumer \`.cjs\` menjalankan \`require()\` dan \`import()\` untuk setiap specifier tersebut serta mengumpulkan seluruh kegagalan agar satu error tidak menyembunyikan kegagalan paket lain.

**Status validasi:** implementasi sudah dikomit pada branch PR, tetapi hasil CI untuk head terbaru belum tersedia. Karena itu jumlah entrypoint aktual yang terdeteksi dan keberhasilan runtime belum boleh diklaim. Pengujian ini berjalan pada Node 22 di release-smoke job; dukungan \`require(esm)\` tetap tunduk pada versi Node dan larangan top-level await di dependency graph.

### 44. Perluasan pemeriksaan browser dari root ke matriks route starter

E2E \`e2e/starters.spec.ts\` kini mendeklarasikan 28 path route pada delapan starter UI, bukan hanya membuka root \`/\`. Setiap path diperiksa untuk respons server non-5xx, body yang tersedia, overflow horizontal pada viewport 390px, fokus keyboard bila kontrol interaktif tersedia, dan pelanggaran axe serious/critical. Route dinamis memakai ID/slug smoke; route terlindungi dapat mengalihkan browser ke halaman login ketika sesi belum terautentikasi.

**Batas audit yang tetap terbuka:** redirect ke login hanya membuktikan guard route dan menguji halaman login, bukan render halaman dashboard/admin yang dilindungi. Route dinamis dengan data yang tidak tersedia dapat menghasilkan halaman 404. Sesi autentikasi fixture dan data seed khusus untuk setiap starter masih diperlukan agar halaman terlindungi serta state detail dapat benar-benar divisualisasikan. Pemeriksaan overflow dan axe juga bukan pengganti review visual manual atas hierarki, spacing, kontras, empty/error/success state, dan konsistensi komponen.

**Status validasi:** perubahan matriks route sudah dikomit pada branch PR, tetapi CI head terbaru belum tersedia. Checklist audit visual/keyboard tidak ditandai selesai sampai hasil CI dan pemeriksaan manual atas halaman terlindungi serta state penting ditinjau.


### 45. Perbaikan hasil CI pertama pada matriks route

Run 409 (head \`8775bc5\`) menemukan dua masalah konkret:
- Route blog yang diuji menggunakan slug yang tidak ada pada fixture migrasi. Respons 404 berupa teks biasa kemudian salah didiagnosis axe sebagai dokumen tanpa title/lang. Matriks kini memakai slug post demo yang benar-benar dibuat oleh migrasi.
- Input jumlah produk pada halaman detail ecommerce tidak memiliki label yang terhubung. Halaman kini menampilkan label "Jumlah" yang membungkus input kuantitas dan memberikan accessible name.

Matriks browser juga kini melakukan login menggunakan akun admin development yang disediakan migrasi sebelum membuka route admin/pesanan yang dilindungi. Dengan demikian audit tidak berhenti pada redirect login untuk route terlindungi.

**Status:** perubahan sudah masuk ke branch PR. Hasil CI untuk head terbaru belum tersedia; perbaikan baru dinyatakan lolos setelah job Playwright + axe dan seluruh job lain selesai pada commit yang sama.


### 46. CI menemukan login E2E berulang dan tautan teks tanpa pembeda visual

Run 412 pada head `4f02e75` menyelesaikan delapan job, tetapi job E2E gagal. Analisis log menemukan dua akar masalah:
- Tes matriks membuka ulang `/login` untuk setiap route terlindungi. Setelah login pertama berhasil, aplikasi mengalihkan pengguna yang sudah terautentikasi dari `/login` ke `/admin`, sehingga tes berikutnya menunggu input email yang memang tidak lagi ditampilkan. Tes kini menyimpan status autentikasi dan hanya melakukan login satu kali per starter.
- Axe mendeteksi `link-in-text-block` pada tautan "Belanja dulu" di halaman keranjang ecommerce. Tautan teks kini diberi underline dan offset; tautan yang tampil sebagai tombol serta brand tetap mempertahankan styling visualnya.

**Status:** perbaikan kode sudah disiapkan pada branch PR. Belum dianggap lolos sampai job E2E dan seluruh quality gates selesai pada commit perbaikan.
