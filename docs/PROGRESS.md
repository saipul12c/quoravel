# Development Progress & Roadmap — Quoravel Ecosystem

**Versi Target Saat Ini:** `0.1.0-beta.1` (Public Beta)  
**Tanggal Inisiasi:** 21 Desember 2026  
**Terakhir Diperbarui:** 23 Desember 2026  
**Owner:** Maintainer `saipul12c`  
**Repositori:** [github.com/saipul12c/quoravel](https://github.com/saipul12c/quoravel)  
**Lisensi:** MIT  
**Dokumen Terkait:** [`PRD.md`](PRD.md), [`ARCHITECTURE.md`](ARCHITECTURE.md)  
**Status Keseluruhan:** Implementasi inti beta tersedia; CI otomatis mencakup kualitas, build, PostgreSQL, E2E, dan axe. Gate tersisa: verifikasi npm/publikasi, coverage threshold, pemeriksaan bundle starter di CI, serta QA keyboard/Safari/Edge.  

---

## 1. Ringkasan Status Fase (Menuju Beta `v0.1.0`)

| Fase | Nama Fase | Target Utama | Status | Progres | Estimasi (proposal) | Pemilik | Dependensi |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Fase 0** | Inisiasi, Fondasi & Registrasi | PRD, Arsitektur, Monorepo, Akun Registry `@quoravel` | 🔄 Gate eksternal tersisa | `13/16 (81%)` | Selesai sebelum Fase 1 dimulai | Maintainer | — |
| **Fase 1** | Core & HTTP Engine (`0.1.0-beta`) | IoC Container, Config, Radix Router, Middleware, Observability | ✅ Selesai | `10/10` | 2–3 minggu | Maintainer | Fase 0 |
| **Fase 2** | Reactive UI & SSR (`0.1.0-beta`) | Signals, DOM Renderer, SSR dasar, Hydration, E2E | 🔄 Berjalan | `8/9` | 2–3 minggu | Maintainer | Fase 1 |
| **Fase 3** | Full-Stack Bridge (`0.1.0-beta`) | Type-safe RPC (`defineAction`), Shared Validation, Otorisasi | ✅ Selesai | `5/5` | 1–2 minggu | Maintainer | Fase 2 |
| **Fase 4** | ORM & Security (`0.1.0-beta`) | Query Builder, Migrations, CSRF, Session, Auth, Hashing | 🔄 Berjalan | `7/8` | 2 minggu | Maintainer | Fase 1 |
| **Fase 5** | CLI & Publikasi Beta `v0.1.0` | `quora` CLI, Starter Template, Docs, Publish `--tag beta` | 🔄 Berjalan | `10/12` | 1–2 minggu | Maintainer | Fase 1–4 |
| **Fase 6** | Stabilisasi & Rilis Stabil `v1.0.0` | Audit Keamanan, Benchmark Penuh, Dokumentasi v1 | ⏳ Belum Dimulai | `0/7` | Bergulir pasca-beta | Maintainer | Fase 5 |

> Progres dihitung dari jumlah task selesai pada §2. Perbarui angka saat checklist berubah.
> Tanggal target per fase ditetapkan setelah Fase 0 selesai; kolom estimasi saat ini bersifat relatif.

---

## 2. Daftar Tugas Terperinci (Checklist Eksekusi Beta `v0.1.0`)

### Fase 0: Inisiasi, Fondasi Monorepo & Registrasi Identitas
- [x] Penetapan nama proyek dan validasi keunikan ekosistem (**Quoravel**).
- [x] Penyusunan dokumen kebutuhan produk (`PRD.md` versi `0.1.1`).
- [x] Penyusunan cetak biru arsitektur dan panduan registrasi paket (`ARCHITECTURE.md`).
- [x] Penyusunan pelacak progres pengembangan (`PROGRESS.md`).
- [x] Repositori GitHub utama tersedia: [saipul12c/quoravel](https://github.com/saipul12c/quoravel).
- [ ] Verifikasi pendaftaran akun/organisasi `@quoravel` di npm dan status 2FA (perlu akses akun npm; tidak dapat dibuktikan dari repository).
- [x] Inisialisasi konfigurasi *workspace* (`pnpm-workspace.yaml`, `package.json` versi `0.1.0-beta.1`, `tsconfig.base.json`).
- [x] Penambahan berkas tata kelola (`README.md`, `LICENSE` MIT, `CONTRIBUTING.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md`).
- [x] Konfigurasi lint/format (`eslint.config.js`, `prettier.config.js`, `.editorconfig`, `.gitignore`, `.npmrc`).
- [x] Inisialisasi Changesets dan struktur `CHANGELOG.md`.
- [x] Siapkan `docker-compose.yml` PostgreSQL untuk test integrasi lokal.
- [x] Tambahkan templat `docs/`, `README.md` per paket, dan `CHANGELOG.md` per paket.
- [ ] Verifikasi proteksi branch, GitHub Environment `npm-publish`, dan token npm granular (pengaturan akun/repository; belum dapat dibuktikan dari file kode).
- [x] Aktifkan Dependabot/`pnpm audit` dan templat issue/PR.
- [x] Konfigurasi CI dasar (`.github/workflows/ci.yml`).
- [x] Implementasi awal paket `@quoravel/contracts`.

### Fase 1: Core & HTTP Engine (`@quoravel/core` & `@quoravel/http` v0.1.0-beta)
- [x] Implementasi `Container` dengan dukungan `bind`, `singleton`, `scoped`, dan deteksi *circular dependency*.
- [x] Implementasi `Application` *lifecycle* (`register` dan `boot` Service Providers).
- [x] Implementasi pemuat konfigurasi dan variabel `.env`.
- [x] Implementasi presedensi konfigurasi dan skema environment variable (ARCHITECTURE §7.3).
- [x] Implementasi *Radix Tree Router* (rute statis, parameter `:id`, grup, dan *named routes*).
- [x] Implementasi *Middleware pipeline* asinkron dan `HttpContext`.
- [x] Implementasi hierarki error (`QuoravelError`, `HttpException`, dll.) dan handler global.
- [x] Implementasi logger terstruktur dengan `requestId` dan endpoint `/_quoravel/health`.
- [x] Siapkan harness `benchmarks/` untuk cold start core.
- [x] Penulisan *unit test* inti; [ ] enforce dan arsipkan ambang coverage `75%` (konfigurasi Vitest menghasilkan laporan, tetapi CI belum menjalankan `test:coverage` atau menetapkan threshold).

### Fase 2: Reactive UI & SSR (`@quoravel/ui` v0.1.0-beta)
- [x] Implementasi primitif reaktivitas: `signal`, `computed`, `effect`, dan `batch`.
- [x] Implementasi *DOM Renderer* dengan pembaruan atribut dan teks secara langsung (*fine-grained*).
- [x] Implementasi kontrol alur komponen (`Show`, `For`).
- [x] Implementasi *Server-Side Renderer (SSR)* dasar dan *Client Hydration*.
- [x] Tangani hydration mismatch dan uji escaping state SSR (`__QUORAVEL_STATE__`).
- [x] Siapkan Playwright untuk E2E SSR/hydration.
- [x] Tambahkan pengujian aksesibilitas otomatis `axe-core` pada E2E CI (beranda dan login); [ ] checklist keyboard manual masih perlu QA lintas browser.
- [ ] Ukur dan arsipkan ukuran bundel starter aktual (target `12 KB` gzip); pemeriksaan anggaran tersedia di `quora build`, tetapi belum dipanggil oleh workflow CI saat ini.
- [ ] Hubungkan pemeriksaan anggaran bundel `quora build` ke CI setelah jalur build starter ditetapkan.

### Fase 3: Full-Stack Bridge (`@quoravel/bridge` v0.1.0-beta)
- [x] Desain dan implementasi API `defineAction` untuk *Server Action* dengan skema validasi.
- [x] Putuskan pustaka validasi schema (OQ-09) dan implementasikan skema bersama klien/server.
- [x] Implementasikan `middleware`/otorisasi pada `defineAction`.
- [x] Implementasi *RPC Client* otomatis dengan propagasi *error* validasi terstruktur.
- [x] Petakan error validasi ke envelope `{ ok: false, error }` per-field.

### Fase 4: ORM & Security Dasar (`@quoravel/orm` & `@quoravel/security` v0.1.0-beta)
- [x] Implementasi adapter driver SQLite dan PostgreSQL.
- [x] Implementasi *Fluent Query Builder* dengan *parameterized queries*.
- [x] Implementasi sistem migrasi dasar (`up` dan `down`).
- [x] Tambahkan test integrasi SQLite dan PostgreSQL, termasuk migrasi dan advisory lock PostgreSQL; CI menjalankannya pada service PostgreSQL 14.
- [x] Implementasi utilitas kriptografi (`AES-256-GCM` & `Argon2id`) serta *CSRF Protection Middleware*.
- [x] Implementasikan session store, cookie `__Host-` di produksi, dan rotasi session ID + token CSRF.
- [x] Implementasikan auth guard `auth()`, signed cookie, dan rotasi `APP_KEY`.
- [x] Implementasikan security headers/CSP, CORS, rate limiting, batas body, dan trusted proxy.

### Fase 5: CLI & Publikasi Publik Beta `v0.1.0-beta.1`
- [x] Pembuatan binari CLI `quora` (`quora new`, `quora dev`, `quora migrate`, `quora migrate:rollback`, `quora build`).
- [x] Pembuatan paket *scaffolding* `create-quoravel` beserta templat `starters/default-app`.
- [x] Konfigurasi GitHub Actions `.github/workflows/publish-beta.yml` untuk rilis otomatis berlabel `beta`.
- [x] Konfigurasi Changesets untuk versi lockstep dan jalankan urutan publikasi (ARCHITECTURE §5.6).
- [x] Verifikasi lokal dengan `npm pack --dry-run` untuk seluruh paket `@quoravel/*` dan `create-quoravel` (hasil lokal; bukan bukti publikasi registry).
- [x] Verifikasi `publint` dan `@arethetypeswrong/cli` untuk setiap paket.
- [x] Lengkapi `docs/` (quickstart, arsitektur, API reference, migrasi, rilis beta).
- [x] Lengkapi `README.md` dan `CHANGELOG.md` setiap paket.
- [ ] Publikasi perdana `v0.1.0-beta.1` ke registry publik (`npm publish --access public --tag beta --provenance`).
- [ ] Uji instalasi bersih dari npm registry menggunakan `npx create-quoravel@beta` (perlu verifikasi registry; hasil uji lokal tidak menggantikan ini).
- [ ] Lakukan audit aksesibilitas dan uji manual Safari/Edge sebelum rilis beta.
- [x] Sediakan harness dan dokumentasi benchmark; [ ] jalankan ulang serta arsipkan angka hasil aktual untuk rilis.

### Fase 6: Menuju Rilis Stabil `v1.0.0` (Pasca-Beta)
- [ ] Pengumpulan dan perbaikan *bug* dari umpan balik pengguna versi `0.1.x`.
- [ ] Peningkatan cakupan pengujian otomatis menjadi minimal `85%`.
- [ ] Audit keamanan menyeluruh (OWASP Top 10) dan pengujian beban (*load testing*).
- [ ] Rilis API plugin publik (`v0.2.0`).
- [ ] Tambahkan adapter sesi Redis dan streaming SSR.
- [ ] Evaluasi unggah berkas multipart dan dukungan Bun/Deno.
- [ ] Pembekuan kontrak API publik dan promosi versi dari `0.x` ke `1.0.0`.

---

## 3. Log Keputusan Teknis (Architecture Decision Records - ADR)

| ID | Tanggal | Keputusan | Alasan |
| :--- | :--- | :--- | :--- |
| **ADR-001** | 21 Des 2026 | Menggunakan struktur *Monorepo* dengan *namespace* `@quoravel/*` | Memudahkan sinkronisasi versi antar paket inti (`core`, `http`, `ui`, `orm`) dalam satu siklus pengembangan. |
| **ADR-002** | 21 Des 2026 | Memilih *Fine-Grained Signals* dibanding *Virtual DOM* untuk `@quoravel/ui` | Mengurangi ukuran bundel klien, menghindari overhead *diffing* pohon komponen, dan mempermudah integrasi SSR/hydration. |
| **ADR-003** | 21 Des 2026 | Menggunakan *Radix Tree* untuk perutean di `@quoravel/http` | Memberikan performa pencocokan rute yang konsisten dan cepat meskipun jumlah rute mencapai ratusan. |
| **ADR-004** | 21 Des 2026 | Mewajibkan *parameterized queries* pada seluruh lapisan `@quoravel/orm` | Mencegah kerentanan *SQL Injection* secara struktural di tingkat *framework*. |
| **ADR-005** | 21 Des 2026 | Memulai publikasi publik pada versi `0.1.0-beta.1` dengan dist-tag `beta` | Memungkinkan komunitas menginstal dan menguji paket lebih awal sambil menjaga ruang iterasi API sebelum `v1.0.0`. |
| **ADR-006** | 21 Des 2026 | Menetapkan lisensi MIT | Lisensi permisif yang konsisten dengan ekosistem npm dan target adopsi beta. |
| **ADR-007** | 21 Des 2026 | Menempatkan `create-quoravel` di `packages/create-quoravel` | Satu pipeline rilis dan versi lockstep untuk paket scaffold dan starter. |
| **ADR-008** | 21 Des 2026 | Urutan middleware `Session → CSRF → Auth` | Token CSRF terikat sesi, sehingga sesi harus di-resolve sebelum validasi. |
| **ADR-009** | 21 Des 2026 | Menunda API plugin publik ke `v0.2.0` | Menjaga ruang lingkup beta; `ServiceProvider` sudah cukup sebagai titik ekstensi awal. |
| **ADR-010** | 21 Des 2026 | Sesi produksi memakai adapter database via ORM | Menghindari ketergantungan Redis pada beta; Redis dievaluasi pasca-beta. |
| **ADR-011** | 21 Des 2026 | Validasi bridge memakai pustaka internal kecil (`v`) | Nol dependensi, tree-shakeable, dan skema yang sama dipakai klien/server (menutup OQ-09). |
| **ADR-012** | 21 Des 2026 | Handler RPC server diekspor dari subpath `@quoravel/bridge/server` | Menjaga bundel klien tidak menarik `@quoravel/http` atau Node built-ins. |
| **ADR-013** | 21 Des 2026 | Hydration berbasis island (`data-island`) dengan marker komentar `<!--q-->` | SSR tetap statis penuh, hidrasi selektif tanpa Virtual DOM. |

---

## 4. Langkah Berikutnya (Immediate Next Actions)
1. **Amankan Identitas npm:** Daftarkan *scope* `@quoravel` di `npmjs.com` dan aktifkan 2FA. (Repositori GitHub [saipul12c/quoravel](https://github.com/saipul12c/quoravel) sudah tersedia.)
2. **Inisialisasi Monorepo:** Buat `pnpm-workspace.yaml`, `package.json` versi `0.1.0-beta.1`, `tsconfig.base.json`, dan berkas tata kelola dasar.
3. **Bangun Paket Pertama:** Mulai menulis kode `@quoravel/contracts` dan `@quoravel/core` agar siap diuji dan dipublikasikan sebagai rilis beta pertama.
4. **Tutup Keputusan Terbuka:** Tentukan pustaka validasi (OQ-09), strategi styling (OQ-10), dan generator API reference (OQ-11) sebelum fase terkait dimulai.

---

## 5. Definisi Selesai (Exit Criteria) per Fase

| Fase | Exit Criteria | Verifikasi |
| :--- | :--- | :--- |
| **Fase 0** | Workspace `pnpm` terinisialisasi, scope npm `@quoravel` + 2FA aktif, `contracts` awal terpasang, CI dasar hijau. | `pnpm install` bersih; `pnpm build` & `pnpm test` lulus; paket `@quoravel/contracts` dapat di-`npm pack --dry-run`. |
| **Fase 1** | Container, Application lifecycle, config, radix router, middleware pipeline, error handler, dan logger lulus unit test. | Coverage paket `core` & `http` ≥ 75%; contoh server minimal merespons rute statis, parameter, dan grup; `GET /_quoravel/health` merespons; benchmark cold start tercatat. |
| **Fase 2** | Signals, renderer fine-grained, SSR dasar, hydration, dan aksesibilitas dasar lulus e2e. | E2E Playwright (Chromium/Firefox) hijau; bundel klien `@quoravel/ui` ≤ 12 KB gzip; `axe-core` tanpa pelanggaran serius. |
| **Fase 3** | `defineAction` + RPC client dengan validasi bersama dan otorisasi berjalan end-to-end. | Test e2e memanggil action dari komponen; error validasi tampil per-field; action tanpa izin ditolak. |
| **Fase 4** | Driver SQLite & PostgreSQL, query builder, migrasi, CSRF, sesi, auth, hashing, enkripsi, dan security headers lulus test. | Satu set test integrasi lulus di dua driver; security test menolak request tanpa token CSRF; sesi dirotasi saat login/logout. |
| **Fase 5** | Seluruh paket inti dan `create-quoravel` terbit `0.1.0-beta.1`; `quora new/dev/build/migrate/migrate:rollback` berfungsi; `docs/` lengkap. | Instalasi bersih `npx create-quoravel@beta` selesai < 3 menit; `npm view @quoravel/* dist-tags` menunjukkan `beta`; audit aksesibilitas dan benchmark dilaporkan. |
| **Fase 6** | Audit OWASP, benchmark penuh, coverage 85%, dan API publik dibekukan. | Laporan audit & benchmark terdokumentasi; `CHANGELOG` menandai `1.0.0`. |

---

## 6. Metrik Pelacakan

| Metrik | Target | Aktual | Cara Ukur |
| :--- | :--- | :--- | :--- |
| Cakupan unit test inti | ≥ 75% (beta), ≥ 85% (v1) | Belum diverifikasi; coverage tidak dijalankan oleh job CI saat ini | Jalankan `pnpm test:coverage`, tetapkan threshold, dan arsipkan laporan CI |
| Ukuran bundel klien `@quoravel/ui` | ≤ 12 KB gzip | `quora build` memiliki pemeriksaan anggaran, tetapi CI belum menjalankan build starter dan angka aktual belum dicatat | Jalankan build starter di CI dan simpan ukuran aktual |
| Cold start `@quoravel/core` | < 50 ms | Belum diukur | Skrip benchmark `benchmarks/` |
| Waktu instalasi bersih | < 3 menit | Belum diukur | Checklist manual `npx create-quoravel@beta` |
| Paket terpublikasi | 8 paket inti `@quoravel/*` + `create-quoravel` | Belum diverifikasi terhadap npm registry | Verifikasi `npm view <paket> dist-tags` untuk setiap paket |
| Rute & komponen contoh di starter | Satu contoh per fitur inti | Perlu audit starter secara terpisah | Review `starters/default-app` |
| Audit aksesibilitas (`axe-core`) | 0 pelanggaran serius | Dua halaman (beranda/login) diuji otomatis; hasil run perlu dilihat pada CI terbaru | QA gate otomatis + manual |
| Dokumentasi paket | README + CHANGELOG di seluruh paket terbit | Berkas tersedia di repo; isi paket arsip perlu diverifikasi saat publish | Pemeriksaan `npm pack` |

---

## 7. Blocker, Risiko & Catatan Operasional

| ID | Deskripsi | Dampak | Mitigasi / Next Step | Status |
| :--- | :--- | :--- | :--- | :--- |
| **BLK-01** | Status scope npm `@quoravel` dan 2FA belum diverifikasi dari sumber akun. | Publikasi beta belum dapat dinyatakan siap. | Periksa organisasi/scope npm, 2FA, dan hak publish. | 🟡 Perlu Verifikasi |
| **BLK-02** | Workspace monorepo sudah tersedia (`pnpm-workspace.yaml`, `package.json`, `pnpm-lock.yaml`). | Tidak ada blocker implementasi workspace. | Pertahankan lockfile dan validasi `pnpm install --frozen-lockfile` di CI. | ✅ Selesai |
| **BLK-03** | CI tersedia dan berjalan pada push/PR; job kualitas, build, PostgreSQL, dan E2E terdefinisi. | Kualitas kode dijaga otomatis pada pipeline. | Pantau status run terbaru dan pertahankan matriks Node/OS. | ✅ Selesai |
| **BLK-04** | Berkas tata kelola utama tersedia di root repository. | Tidak ada blocker tata kelola pada level file. | Tinjau berkala isi kebijakan dan tautannya. | ✅ Selesai |
| **BLK-05** | PostgreSQL 14 service container dan test integrasi tersedia di CI. | Integrasi lintas driver sudah memiliki jalur otomatis. | Tambah skenario edge-case jika ditemukan; QA lokal opsional. | ✅ Selesai |
| **BLK-06** | OQ-09 sudah diputuskan melalui ADR-011; OQ-10 (styling) dan OQ-11 (generator API reference) masih terbuka. | Keputusan UI/docs dapat berubah pada iterasi berikutnya. | Tetapkan keputusan sebelum API beta dibekukan; bukan blocker CI saat ini. | 🟡 Terbuka |
| **BLK-07** | Workflow merujuk GitHub Environment `npm-publish` dan `NPM_TOKEN`, tetapi pengaturan/secret aktual tidak dapat dibaca dari file repository. | Publikasi otomatis belum dapat dipastikan siap. | Verifikasi Environment, approval rules, token granular, dan trusted publishing/provenance. | 🟡 Perlu Verifikasi |

> Risiko produk (scope, performa, keamanan, bus factor, dll.) dilacak di [`PRD.md`](PRD.md) §8.

---

## 8. Tautan Proyek

| Sumber | Tautan |
| :--- | :--- |
| Repositori GitHub | [github.com/saipul12c/quoravel](https://github.com/saipul12c/quoravel) |
| Issues | [github.com/saipul12c/quoravel/issues](https://github.com/saipul12c/quoravel/issues) |
| Discussions | `https://github.com/saipul12c/quoravel/discussions` (aktifkan saat beta) |
| npm Scope | `@quoravel` (status belum diverifikasi) |
| Packagist (opsional) | `quoravel/core` (pasca-beta) |
| Dokumen proyek | [`PRD.md`](PRD.md), [`ARCHITECTURE.md`](ARCHITECTURE.md), [`PROGRESS.md`](PROGRESS.md) |

---

## 9. Checklist Rilis `v0.1.0-beta.1` (QA Gate)

- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test`, dan `pnpm build` bersih pada run rilis terbaru.
- [ ] Unit + integration test hijau dan laporan coverage ≥ 75% (CI saat ini belum enforce coverage threshold).
- [ ] E2E SSR/hydration hijau di Chromium dan Firefox; uji manual Safari dan Edge tercatat.
- [ ] `npm pack --dry-run` setiap paket memuat `dist`, `README.md`, `CHANGELOG.md`, dan `LICENSE`; hasil per-paket disimpan sebagai bukti.
- [ ] `publint` dan `@arethetypeswrong/cli` lulus untuk setiap paket.
- [ ] Uji instalasi bersih di direktori sementara (`npx create-quoravel@beta my-app`), dev server menyala < 3 menit.
- [ ] `CHANGELOG.md` diperbarui dan tag git `v0.1.0-beta.1` dibuat.
- [ ] `npm publish --access public --tag beta --provenance` dijalankan dari CI.
- [ ] `README.md` dan docs quickstart diperbarui dengan tautan registry.
- [ ] Audit aksesibilitas (`axe-core`) dan uji keyboard manual lulus untuk komponen inti dan `default-app`.
- [ ] `docs/` lengkap (quickstart, arsitektur, API reference, migrasi, rilis beta) dan setiap paket memiliki README + CHANGELOG.
- [ ] Benchmark cold start dan ukuran bundel UI dilaporkan dan memenuhi anggaran.
- [ ] Health endpoint merespons dan graceful shutdown terverifikasi pada `SIGTERM`.

---

## 10. Catatan Lingkungan & Known Issues

* Pengembangan saat ini di Windows (PowerShell) dengan Node.js 20+; CI utama Linux (Ubuntu) sehingga path berkas wajib dinormalisasi.
* Gunakan `pnpm` (bukan npm/yarn) agar lockfile konsisten dengan workspace.
* PostgreSQL untuk test integrasi dijalankan via Docker Compose lokal atau service container CI.
* Bun/Deno belum didukung pada beta.
* Adapter PHP/Packagist ditunda pasca-beta.
* Dev server beta melakukan *reload* berkas, belum HMR penuh.
* Session store memory hanya untuk pengembangan; produksi multi-instance wajib adapter database.
* Native module (`argon2`, `better-sqlite3`) harus diuji di Windows dev dan Linux CI; sediakan prebuilt atau dokumentasikan build tools.
* Uji manual Safari/Edge dilakukan sebelum setiap rilis beta karena E2E otomatis hanya Chromium/Firefox.
* Jangan menyimpan `APP_KEY` atau token npm di berkas yang di-commit; gunakan `.env` lokal dan GitHub Secrets.

---


## 12. Audit Implementasi Repository (23 Desember 2026)

Audit ini memisahkan hal yang dapat dibuktikan dari source/CI dengan hal yang membutuhkan akses akun eksternal. Baseline pemeriksaan source: branch `main`, commit `e4759681dbbdc9856c530c84b7bfba4b768b3c0b`; perubahan audit ini berada pada branch `chore/roadmap-and-qa-gaps`.

### Terverifikasi dari source dan workflow
- CI memiliki job lint/typecheck/test pada Ubuntu Node 20, Ubuntu Node 22, dan Windows Node 22; job build; PostgreSQL 14; serta E2E Playwright dengan axe-core.
- Test E2E axe memeriksa halaman beranda dan login terhadap tag WCAG 2.2 AA dan menggagalkan tes pada pelanggaran berdampak serious/critical.
- ORM memiliki integration test SQLite untuk CRUD, transaksi, SQL injection, dan migrasi; PostgreSQL integration test memeriksa CRUD, rollback transaksi, dan migrasi dengan advisory lock.
- HTTP adapter memiliki test server dan test graceful shutdown dasar.
- Fitur yang memang ditunda berdasarkan keputusan produk: API plugin publik, Redis session adapter, streaming SSR, multipart upload, Bun/Deno, dan HMR penuh. Fitur-fitur ini bukan blocker beta selama ruang lingkup PRD tidak berubah.

### Belum dapat diverifikasi hanya dari repository
- Kepemilikan/aktivasi scope npm `@quoravel`, status 2FA, hasil publikasi paket, dan apakah `npx create-quoravel@beta` saat ini dapat diinstal dari registry.
- Coverage aktual: Vitest hanya mengonfigurasi reporter, sementara workflow CI tidak menjalankan `pnpm test:coverage` dan tidak menetapkan threshold coverage.
- Ukuran bundle aktual: pemeriksaan 12 KB ada di perintah `quora build`, tetapi workflow CI saat ini hanya menjalankan build workspace; starter build dan pemeriksaan anggaran belum menjadi job CI.
- Proteksi branch, konfigurasi Environment `npm-publish`, serta keberadaan dan validitas secret/token npm. Workflow merujuk Environment dan secret tersebut, tetapi tidak membuktikan pengaturan akun.
- QA keyboard manual, Safari, dan Edge.

### Prioritas berikutnya
1. Verifikasi publikasi dan instalasi dari npm registry sebelum menyatakan beta tersedia untuk publik.
2. Tambahkan job CI untuk coverage dengan threshold 75% dan build starter yang menjalankan pemeriksaan anggaran bundle, lalu arsipkan laporannya.
3. Lakukan checklist keyboard dan browser Safari/Edge; catat versi browser, OS, dan hasil.
4. Perbarui checklist rilis hanya setelah bukti di atas tersedia.

> Catatan: status hijau pada CI membuktikan job yang didefinisikan berhasil pada commit yang diuji, bukan bahwa seluruh acceptance criteria produk atau konfigurasi eksternal telah terpenuhi.

## 13. Riwayat Pembaruan Dokumen (Tambahan)

| Tanggal | Versi | Perubahan |
| :--- | :--- | :--- |
| 23 Des 2026 | Audit 1 | Memperbaiki status workspace/CI/PostgreSQL/a11y otomatis yang sudah tersedia, menghapus klaim coverage 0% yang tidak berdasar, dan menambahkan pemisahan verifikasi source vs konfigurasi eksternal. |
