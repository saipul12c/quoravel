# Product Requirements Document (PRD) — Quoravel Ecosystem

**Versi Dokumen:** 0.1.1 (Beta)  
**Status:** Beta ecosystem — repository source baseline `v0.2.0-beta.3` (initial beta: `v0.1.0-beta.1`)  
**Tanggal Pembaruan:** 23 Desember 2026  
**Nama Proyek:** Quoravel  
**Repositori:** [github.com/saipul12c/quoravel](https://github.com/saipul12c/quoravel)  
**Lisensi:** MIT  
**Dokumen Terkait:** [`ARCHITECTURE.md`](ARCHITECTURE.md), [`PROGRESS.md`](PROGRESS.md)  

---

> Catatan versi: kebutuhan awal ditulis untuk beta pertama `0.1.0-beta.1`. Repository kini menyiapkan baseline `0.2.0-beta.3` secara lockstep; versi npm terakhir yang terbit adalah `0.2.0-beta.2`. Seluruh versi masih beta; status publikasi npm harus dibuktikan melalui [panduan rilis](RELEASE.md), bukan diasumsikan dari manifest.

## 1. Visi & Latar Belakang
**Quoravel** adalah ekosistem *full-stack web framework* terpadu yang menggabungkan pengalaman pengembangan (*Developer Experience* / DX) ekspresif ala **Laravel** di sisi *backend* dengan arsitektur *reactive UI* berkinerja tinggi berbasis *fine-grained reactivity* ala **React/Signals** di sisi *frontend*.

### Masalah yang Diselesaikan
1. **Fragmentasi Ekosistem:** Pengembang sering kali harus merakit sendiri komunikasi antara *backend* dan *frontend* (validasi ganda, sinkronisasi tipe data API, konfigurasi *bundler* rumit).
2. **Overhead Runtime:** Banyak *framework* modern membawa beban dependensi pihak ketiga yang besar sejak hari pertama.
3. **Kurva Belajar Terpisah:** Sintaks *backend* dan *frontend* memiliki paradigma yang bertolak belakang.

### Solusi Quoravel
Menyediakan **satu ekosistem terpadu** (*monorepo* modular) dengan *zero-config bridge* antara *backend* dan *frontend*, tipe data end-to-end yang terjamin, CLI terpusat, serta *core* yang ramping tanpa dependensi eksternal yang tidak perlu.

### Tujuan Rilis Beta (Goals)
1. Membuktikan alur *end-to-end* Quoravel: *scaffold* proyek → dev server → rute, aksi, dan komponen → *build* produksi.
2. Memvalidasi DX inti (container, router, signals, bridge, ORM, CLI) bersama komunitas beta sebelum kontrak API dibekukan di `v1.0.0`.
3. Menerbitkan seluruh paket inti `@quoravel/*` versi `0.2.0-beta.3` ke npm dengan deklarasi tipe (`.d.ts`) yang valid.

### Non-Tujuan Rilis Beta (Non-Goals)
1. Stabilitas API permanen: *breaking changes* masih diizinkan sepanjang siklus `0.1.x`.
2. Adapter PHP/Composer, *visual page builder*, dan *managed hosting* (ditunda hingga setelah rilis inti JS/TS).
3. Dukungan runtime di luar Node.js (Deno, edge runtime) dan browser lama.
4. Fitur ORM lanjutan (relasi *eager loading*, query cache, seeding kompleks) di luar *query builder* dan migrasi dasar.
5. API plugin/ekstensi publik formal (ditunda ke `v0.2.0`; pada beta ekstensi dilakukan melalui `ServiceProvider`).
6. Unggah berkas multipart dan streaming SSR (dievaluasi di `v0.2.0`; lihat OQ-02).

---

## 2. Target Pengguna (Personas)
1. **Early Adopter & Beta Tester:** Pengembang yang menguji API inti Quoravel versi `0.2.0-beta`, memberikan umpan balik DX, dan melaporkan *edge case*.
2. **Solo Full-Stack Developer / Indie Hacker:** Membutuhkan kecepatan tinggi dari ide hingga rilis prototipe tanpa menghabiskan waktu untuk *boilerplate* dan konfigurasi alat.
3. **Kontributor Ekosistem / Pembuat Plugin:** Membutuhkan kontrak *interface* (`Contracts`) dan siklus hidup (*lifecycle hooks*) yang jelas untuk membangun paket ekstensi.

### Pemangku Kepentingan (Stakeholders)
| Peran | Tanggung Jawab |
| :--- | :--- |
| **Maintainer / Project Lead** (`saipul12c`) | Arah produk, rilis, keamanan, dan publikasi registry. |
| **Beta Tester / Early Adopter** | Menguji API inti dan melaporkan *edge case* serta umpan balik DX. |
| **Kontributor / Pembuat Plugin** | Membangun ekstensi di atas `Contracts` dan *lifecycle hooks*. |
| **Pengguna Akhir Pengembang** | Tim yang mengadopsi hasil scaffold `create-quoravel` untuk aplikasi mereka. |

---

## 3. Ruang Lingkup Produk (Scope — Beta v0.1.0)

### 3.1. Komponen Ekosistem Utama (In-Scope v0.2.0-beta)
| Paket / Modul | Versi Target | Peran Utama |
| :--- | :--- | :--- |
| `@quoravel/contracts` | `0.2.0-beta.3` | Definisi kontrak antarmuka (*interfaces*) dan tipe data dasar lintas paket. |
| `@quoravel/core` | `0.2.0-beta.3` | *Service Container* (Dependency Injection), *Service Provider*, dan konfigurasi dasar. |
| `@quoravel/http` | `0.2.0-beta.3` | *Router* berkinerja tinggi, *Request/Response abstraction*, dan *Middleware pipeline*. |
| `@quoravel/ui` | `0.2.0-beta.3` | *Reactive UI engine* berbasis *Signals*, *component renderer* dasar, dan *SSR* eksperimental. |
| `@quoravel/bridge` | `0.2.0-beta.3` | Protokol komunikasi awal antara *backend* dan *frontend* (*type-safe RPC/action*). |
| `@quoravel/orm` | `0.2.0-beta.3` | *Query Builder* dasar, adapter SQLite/PostgreSQL, dan *Schema Migration* sederhana. |
| `@quoravel/security` | `0.2.0-beta.3` | Perlindungan CSRF, sesi & cookie, *password hashing*, enkripsi inti, dan *auth guard* dasar. |
| `@quoravel/cli` (`quora`) | `0.2.0-beta.3` | Perkakas baris perintah untuk *scaffolding* (`quora new`), *dev server*, *build*, dan migrasi. |
| `create-quoravel` | `0.2.0-beta.3` | Pembungkus `npx create-quoravel@beta` yang mendistribusikan templat `starters/default-app` (nama paket masih OQ-05). |
| `starters/default-app` | Mengikuti `0.2.0-beta.3` | Templat proyek awal; tidak dipublikasikan terpisah, dibundel oleh `create-quoravel` dan `quora new`. |

### 3.2. Di Luar Ruang Lingkup (Out-of-Scope v0.2.0-beta)
* Jaminan stabilitas API permanen (*breaking changes* masih diizinkan selama fase `0.x` sebelum `1.0.0`).
* Dukungan multi-bahasa pemrograman di luar runtime utama (adapter PHP/Composer bersifat opsional/eksperimental setelah paket inti JS/TS rilis).
* *Visual drag-and-drop page builder* dan *managed cloud hosting*.
* API plugin/ekstensi publik formal, unggah berkas multipart, dan streaming SSR (ditunda/dievaluasi di `v0.2.0`).

---

## 4. Kebutuhan Fungsional (Functional Requirements — v0.1.0)

### FR-01: Service Container & Dependency Injection
* Sistem harus mendukung pendaftaran *binding* (`bind`, `singleton`, `scoped`, `instance`).
* Resolusi dependensi otomatis berdasarkan kontrak/token tanpa konfigurasi berulang.

### FR-02: Routing & Middleware
* Mendukung metode HTTP standar (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`, `OPTIONS`).
* Mendukung parameter dinamis (`/users/:id`), *route grouping* dengan *prefix*, dan *named routes*.
* *Middleware pipeline* berlapis (global, grup, dan per-rute) dengan eksekusi asinkron berurutan.

### FR-03: Reactive UI & Komponen (`@quoravel/ui`)
* Pembuatan komponen deklaratif dengan pembaruan DOM terarah (*fine-grained updates*) tanpa *Virtual DOM diffing* yang berat.
* Dukungan *state* lokal (`signal`), nilai turunan (`computed`), efek samping (`effect`), dan pembaruan terkelompok (`batch`).
* Model komponen minimal: `defineComponent({ props, setup })`, *lifecycle* `onMount`/`onUnmount`, serta kontrol alur `Show` dan `For`.
* *Escaping* otomatis pada teks dan atribut; HTML mentah hanya melalui opt-in eksplisit.
* Dukungan *SSR* dasar dan *client hydration*.

### FR-04: Full-Stack Bridge (`@quoravel/bridge`)
* Fungsi *server action* dapat dipanggil langsung dari komponen UI dengan inferensi tipe parameter dan nilai kembalian.
* Validasi skema tunggal yang berjalan di sisi klien dan sisi server (pustaka validasi diputuskan pada OQ-09).
* Setiap action dapat mendeklarasikan *middleware*/guard; RPC tidak memberikan otorisasi implisit.

### FR-05: Database & ORM (`@quoravel/orm`)
* *Fluent Query Builder* yang mencegah *SQL Injection* melalui *parameterized queries*.
* Dukungan migrasi dasar (`up` dan `down`) melalui CLI.

### FR-06: Distribusi & Instalasi Paket
* Paket dapat diinstal melalui *package manager* standar (`npm install @quoravel/core` atau `npx create-quoravel@beta`).
* Mendukung tag rilis `beta` di *package registry* publik sehingga tidak tercampur dengan rilis stabil masa depan.

### FR-07: CLI & Perkakas Pengembang (`@quoravel/cli`)
* `quora new <app>` membuat proyek dari templat `starters/default-app` tanpa konfigurasi tambahan.
* `quora dev` menjalankan *dev server* dengan pemuatan ulang otomatis saat berkas berubah.
* `quora build` menghasilkan artefak produksi (`dist/server` dan `dist/client`) yang dapat dijalankan langsung.
* `quora migrate` dan `quora migrate:rollback` menjalankan migrasi database (`up`/`down`) dari CLI.
* `quora --version` dan `quora --help` menampilkan versi serta daftar perintah; setiap perintah mengembalikan *exit code* non-nol saat gagal.

### FR-08: Keamanan & Sesi (`@quoravel/security`)
* Middleware CSRF aktif secara bawaan pada seluruh rute mutasi dengan token yang dapat diputar, dikirim melalui header `X-CSRF-Token` atau field form.
* *Password hashing* menggunakan `Argon2id` beserta utilitas verifikasi dan *rehash* otomatis.
* Enkripsi simetris `AES-256-GCM` dan utilitas *signed cookie*.
* Manajemen sesi berbasis cookie `HttpOnly`, `SameSite=Lax`, dan `Secure` di produksi, dengan rotasi ID saat login/logout serta antarmuka penyimpanan sesi yang dapat dikonfigurasi.

### FR-09: Observability & Operasional
* Logger terstruktur dengan `requestId` pada setiap baris log dan redaksi rahasia (`APP_KEY`, password, token).
* Endpoint `GET /_quoravel/health` mengembalikan status dan versi aplikasi.
* *Graceful shutdown* pada `SIGTERM`/`SIGINT`: berhenti menerima koneksi baru, menyelesaikan request berjalan dengan batas waktu, lalu menutup koneksi database.

---

## 5. Kebutuhan Non-Fungsional (Non-Functional Requirements — v0.1.0)
1. **Performa:**
   * *Cold start* aplikasi *core* di bawah `50ms` (diukur oleh skrip di `benchmarks/`).
   * Ukuran bundel inti `@quoravel/ui` di sisi klien maksimal `12 KB` (*gzipped*, gerbang CI).
2. **Keamanan:**
   * Perlindungan CSRF aktif secara bawaan pada seluruh rute mutasi (`POST`, `PUT`, `PATCH`, `DELETE`).
   * *Escaping* otomatis pada ekspresi teks di dalam komponen UI.
3. **Reliabilitas & Pengujian:**
   * Cakupan *unit test* minimal `75%` untuk rilis `0.2.0-beta` (meningkat menjadi `85%+` pada `v1.0.0`).
   * Mematuhi *Semantic Versioning Pre-release* (`0.2.0-beta.3`, `0.2.0-beta.2`, dst.).
4. **Aksesibilitas:**
   * Komponen bawaan menghasilkan HTML semantik, dapat dioperasikan dengan keyboard, dan memiliki *focus state* yang terlihat.
   * Target kepatuhan `WCAG 2.2 AA` untuk komponen inti dan templat `default-app`, diverifikasi dengan `axe-core` dan checklist keyboard manual pada QA gate.
5. **Kompatibilitas:**
   * Runtime server: `Node.js >= 20` (LTS) dengan *package manager* `pnpm 9` untuk pengembangan *workspace*.
   * Browser: Chrome, Edge, Firefox, dan Safari dua versi stabil terakhir. Pada beta, E2E otomatis hanya mencakup Chromium dan Firefox; Safari dan Edge diuji manual pada QA gate.
   * Database: SQLite `>= 3.35` dan PostgreSQL `>= 14`.
6. **Dokumentasi:**
   * Setiap paket wajib memiliki `README.md` sendiri, API reference yang dihasilkan dari tipe TypeScript, dan entri `CHANGELOG.md` sebelum dipublikasikan.
   * Panduan *quickstart*, dokumentasi arsitektur, API reference, panduan migrasi, dan panduan rilis beta wajib tersedia di folder `docs/` (lihat ARCHITECTURE §5.5).

---

## 6. Metrik Keberhasilan Rilis Beta (v0.1.0)
* **Instalasi Bersih:** Pengguna baru dapat menjalankan `npx create-quoravel@beta my-app` dan menyalakan server lokal dalam waktu kurang dari `3 menit`.
* **Publikasi Registry:** Seluruh paket inti `@quoravel/*` terbit di *package registry* publik dengan *type definitions* (`.d.ts`) yang valid.
* **Umpan Balik Terstruktur:** Terkumpulnya laporan pengujian komunitas untuk mematangkan kontrak API menuju `v0.2.0` dan `v1.0.0`.

---

## 7. User Stories & Kriteria Penerimaan (Acceptance Criteria)

| ID | User Story | Kriteria Penerimaan |
| :--- | :--- | :--- |
| **US-01** | Sebagai pengembang aplikasi, saya ingin mengikat dan me-resolve layanan lewat kontainer agar dependensi tidak dikonstruksi manual. | `bind`, `singleton`, `scoped`, dan `instance` berfungsi; resolusi bersarang otomatis; *circular dependency* menghasilkan error yang jelas. |
| **US-02** | Sebagai pengembang, saya ingin mendefinisikan rute HTTP dan middleware agar request ditangani secara terprediksi. | Seluruh metode HTTP pada FR-02 didukung; parameter `:id`, grup `prefix`, dan named route lolos unit test; middleware global/grup/rute berjalan berurutan dan asinkron. |
| **US-03** | Sebagai pengembang frontend, saya ingin komponen UI bereaksi terhadap state tanpa Virtual DOM agar antarmuka cepat. | Mengubah `signal` hanya memperbarui node terkait; `computed` malas dan ter-cache; `effect` dibersihkan saat komponen dilepas. |
| **US-04** | Sebagai pengembang full-stack, saya ingin memanggil server action dari UI dengan tipe dan validasi yang sama. | Satu skema validasi dipakai di klien dan server; kesalahan validasi tampil terstruktur per-field; tipe parameter dan hasil terinferensi di editor. |
| **US-05** | Sebagai pengembang, saya ingin menulis query dan migrasi database dengan aman. | Nilai dinamis selalu diparameterisasi; `up`/`down` berjalan lewat CLI; driver SQLite dan PostgreSQL lolos test integrasi yang sama. |
| **US-06** | Sebagai pengguna, saya ingin memasang Quoravel dengan satu perintah. | `npx create-quoravel@beta my-app` berhasil di lingkungan bersih; seluruh paket ter-install dari registry dengan `.d.ts` valid. |
| **US-07** | Sebagai pengembang, saya ingin satu CLI untuk scaffold, dev, build, dan migrasi. | Setiap perintah memiliki `--help`; `quora dev` memuat ulang saat berkas berubah; `quora build` menghasilkan artefak yang dapat dijalankan. |
| **US-08** | Sebagai pengguna, saya ingin aplikasi terlindungi dari CSRF dan kebocoran kredensial secara default. | Rute mutasi tanpa token ditolak `403`; password disimpan sebagai hash Argon2id; sesi dirotasi saat login/logout. |
| **US-09** | Sebagai pengembang, saya ingin komponen bawaan dapat diakses dengan keyboard dan pembaca layar. | Seluruh komponen inti lolos `axe-core` tanpa pelanggaran serius; navigasi keyboard dan *focus state* terverifikasi manual; templat `default-app` memenuhi target `WCAG 2.2 AA`. |
| **US-10** | Sebagai pengembang baru, saya ingin dokumentasi yang cukup untuk memasang, memahami, dan berkontribusi. | `docs/` memuat quickstart, arsitektur, API reference, panduan migrasi, dan panduan rilis; setiap paket memiliki `README.md` dan `CHANGELOG.md`. |

---

## 8. Risiko, Asumsi & Dependensi

### 8.1. Risiko & Mitigasi
| ID | Risiko | Dampak | Mitigasi |
| :--- | :--- | :--- | :--- |
| **RSK-01** | *Scope creep* fitur baru di siklus beta. | Rilis tertunda; fokus QA berkurang. | Kunci ruang lingkup §3.2; fitur baru masuk `v0.2.0`. |
| **RSK-02** | Anggaran bundel `@quoravel/ui` `12 KB` gzip terlampaui. | Klaim performa tidak terpenuhi. | Pemeriksaan anggaran di CI, *tree-shaking*, benchmark per PR. |
| **RSK-03** | Celah keamanan (XSS saat SSR, CSRF, SQL injection). | Kepercayaan pengguna rusak. | *Parameterized query*, *escaping* bawaan, audit OWASP, security test. |
| **RSK-04** | Ketergantungan pada satu maintainer (*bus factor*). | Proyek mandek bila maintainer tidak aktif. | Dokumentasi lengkap, CI otomatis, panduan kontribusi, pencarian co-maintainer. |
| **RSK-05** | Perbedaan perilaku antar platform (Windows dev vs Linux CI). | Bug lingkungan sulit direproduksi. | Normalisasi path, matriks CI Windows + Linux, Docker untuk PostgreSQL. |
| **RSK-06** | Kompleksitas *bridge* RPC (paritas validasi klien/server). | Data tidak konsisten; error tidak jelas. | Satu skema dipakai kedua sisi, test e2e, format error terstruktur. |
| **RSK-07** | Publikasi registry terhambat 2FA/token/provenance. | Beta tidak bisa dirilis tepat waktu. | Siapkan token granular + 2FA sebelum peluncuran; uji `npm publish --dry-run`. |

### 8.2. Asumsi
1. *Scope* npm `@quoravel` tersedia dan dapat diverifikasi saat fase 0.
2. Repositori GitHub `saipul12c/quoravel` tetap publik dan menjadi sumber tunggal kode.
3. Pengguna beta menjalankan Node.js LTS pada browser modern; tidak ada kebutuhan browser lama.
4. Adapter PHP hanya dievaluasi setelah `0.1.x` JS/TS stabil.

### 8.3. Dependensi Eksternal
| Dependensi | Kegunaan | Risiko |
| :--- | :--- | :--- |
| npm Registry | Distribusi paket `@quoravel/*`. | Ketersediaan scope, limit ukuran paket. |
| GitHub Actions | CI, test matrix, publikasi. | Kuota menit; perubahan kebijakan runner. |
| SQLite / PostgreSQL | Penyimpanan data & test integrasi. | Perbedaan dialek SQL. |
| Browser modern | Uji SSR & hydration. | Perbedaan implementasi DOM. |
| Docker (lokal/CI) | Menjalankan PostgreSQL untuk test. | Kebutuhan resource mesin pengembang. |

---

## 9. Dukungan Platform & Kompatibilitas

| Komponen | Didukung di `0.2.0-beta` | Catatan |
| :--- | :--- | :--- |
| Runtime server | `Node.js >= 20 LTS` | Windows, macOS, dan Linux untuk pengembangan; Linux untuk CI/produksi. |
| Package manager | `pnpm 9` | Satu-satunya workspace manager yang diuji resmi. |
| Bahasa & modul | TypeScript 5.x, ESM | Tanpa output CommonJS pada `0.1.x`. |
| Browser klien | Chrome, Edge, Firefox, Safari (2 versi stabil terakhir) | Hidrasi SSR diuji di Chromium dan Firefox. |
| Database | SQLite `>= 3.35`, PostgreSQL `>= 14` | Keduanya melewati satu set test integrasi yang sama. |
| Belum didukung | Bun, Deno, edge runtime, browser lama, adapter PHP | Dapat dievaluasi setelah `v1.0.0`. |

---

## 10. Alternatif & Kompetitor

| Alternatif | Kekuatan | Posisi Quoravel |
| :--- | :--- | :--- |
| **Laravel (+ Inertia/Livewire)** | Ekosistem PHP dewasa, dokumentasi lengkap. | Membawa DX ala Laravel ke TypeScript penuh dengan UI reaktif bawaan. |
| **Next.js** | Ekosistem React besar, dukungan hosting luas. | Fine-grained signals tanpa Virtual DOM dan backend terintegrasi yang lebih ringan. |
| **Nuxt** | DX Vue yang mulus dan modul ekosistem. | Satu bahasa untuk server & klien dengan bridge tipe end-to-end tanpa lapisan tambahan. |
| **SvelteKit** | Compiler reaktif, bundel kecil. | Signals runtime + kontainer backend + ORM dalam satu monorepo, bukan hanya lapisan UI. |
| **AdonisJS** | Backend TypeScript ala Laravel. | Menambahkan UI reaktif terintegrasi dan bridge RPC pada fondasi backend yang mirip. |

---

## 11. Pertanyaan Terbuka & Keputusan (Open Questions / Decisions)

| ID | Pertanyaan | Dampak | Pemilik | Target Keputusan / Status |
| :--- | :--- | :--- | :--- | :--- |
| **OQ-01** | Apakah Bun/Deno didukung setelah beta? | Tooling & test matrix. | Maintainer | Terbuka — evaluasi pasca-beta. |
| **OQ-02** | Apakah SSR *streaming* masuk `0.2.0-beta` atau `0.2.0`? | Arsitektur renderer & bundle. | Maintainer | Terbuka — sebelum Fase 2 selesai. |
| **OQ-03** | Penyimpanan sesi default untuk produksi: SQLite, database ORM, atau Redis adapter? | Keamanan & skalabilitas. | Maintainer | **Diputuskan:** memory untuk dev, adapter database via ORM untuk produksi; Redis pasca-beta. |
| **OQ-04** | Kapan adapter PHP/Packagist dikerjakan? | Ruang lingkup rilis. | Maintainer | Ditunda pasca-beta. |
| **OQ-05** | Nama paket scaffold: `create-quoravel` atau `@quoravel/create`? | Penamaan publik & `npx`. | Maintainer | Terbuka — sebelum Fase 5. |
| **OQ-06** | Bahasa dokumentasi resmi: Indonesia, Inggris, atau keduanya? | Jangkauan komunitas. | Maintainer | Terbuka — sebelum Fase 5. |
| **OQ-07** | Apakah komponen `portal`/`teleport` dibutuhkan di beta? | Kelengkapan UI. | Maintainer | Terbuka — sebelum Fase 2 selesai. |
| **OQ-08** | Lisensi proyek | Distribusi & kontribusi. | Maintainer | **Diputuskan: MIT.** |
| **OQ-09** | Pustaka validasi schema bersama (Zod, Valibot, atau internal)? | Ukuran bundel & API bridge. | Maintainer | **Diputuskan:** pustaka internal kecil (`v`) di `@quoravel/bridge` (ADR-011). |
| **OQ-10** | Strategi styling: CSS global, CSS modules, atau utility-first? | DX UI & ukuran bundel. | Maintainer | Terbuka — sebelum Fase 2. |
| **OQ-11** | Generator API reference: TypeDoc atau alat lain? | Publikasi dokumentasi. | Maintainer | Terbuka — sebelum Fase 5. |
| **OQ-12** | Apakah API plugin publik masuk beta? | Ekstensibilitas & ruang lingkup. | Maintainer | **Diputuskan:** ditunda ke `v0.2.0`; beta via `ServiceProvider`. |
| **OQ-13** | Lokasi paket `create-quoravel`: monorepo atau repo terpisah? | Distribusi & CI. | Maintainer | **Diputuskan:** `packages/create-quoravel` di monorepo. |

---

## 12. Glossary

| Istilah | Definisi |
| :--- | :--- |
| **Monorepo** | Satu repositori yang menampung banyak paket terkait dalam satu workspace. |
| **IoC Container** | Kontainer yang mendaftarkan dan me-resolve dependensi secara otomatis (*inversion of control*). |
| **Service Provider** | Kelas yang mendaftarkan binding dan menjalankan logika *boot* pada lifecycle aplikasi. |
| **Radix Tree** | Struktur pohon untuk pencocokan rute berdasarkan segmen URL. |
| **Middleware** | Lapisan fungsi yang mengintersepsi request/response sebelum/sesudah handler. |
| **Signal** | Nilai reaktif yang memberi tahu dependensinya ketika berubah. |
| **Fine-Grained Reactivity** | Pembaruan UI hanya pada node yang bergantung pada nilai yang berubah, tanpa VDOM diffing. |
| **Computed** | Nilai turunan yang dihitung ulang hanya saat dependensinya berubah (malas & ter-cache). |
| **Effect** | Fungsi sampingan yang dijalankan ulang saat dependensi reaktifnya berubah. |
| **SSR** | *Server-Side Rendering*: menghasilkan HTML di server lalu menghidrasinya di klien. |
| **Hydration** | Proses menautkan reaktivitas klien ke markup HTML hasil SSR tanpa merender ulang seluruh DOM. |
| **Bridge / Server Action** | Lapisan RPC tipe-aman yang memanggil fungsi server dari komponen UI. |
| **Parameterized Query** | Query SQL dengan nilai dikirim terpisah sebagai parameter untuk mencegah injeksi. |
| **Migration** | Skrip berversi untuk mengubah skema database (`up`) dan membatalkannya (`down`). |
| **CSRF** | *Cross-Site Request Forgery*: serangan yang memaksa pengguna mengirim request tanpa sadar; ditangkal dengan token. |
| **Argon2id** | Algoritma hashing password yang tahan terhadap serangan GPU (*memory-hard*). |
| **AES-256-GCM** | Enkripsi simetris terautentikasi dengan kunci 256-bit. |
| **dist-tag** | Label versi di npm (mis. `beta`, `latest`) yang menentukan paket mana yang dipasang pengguna. |
| **Pre-release** | Versi sebelum stabil (`0.2.0-beta.3`) yang belum menjamin kompatibilitas API. |
| **Provenance** | Bukti asal artefak npm yang diterbitkan dari CI sehingga dapat diverifikasi. |
| **Scoped Container** | Container yang hidup selama satu request dan dibersihkan setelahnya. |
| **CSP** | *Content Security Policy*: header yang membatasi sumber skrip, gaya, dan koneksi browser. |
| **Rate Limiting** | Pembatasan jumlah request per klien dalam jendela waktu tertentu. |
| **Graceful Shutdown** | Penghentian server dengan menyelesaikan request berjalan sebelum keluar. |
| **create-quoravel** | Paket pembungkus `npx` untuk membuat proyek Quoravel dari starter. |

---

## 13. Riwayat Dokumen

| Tanggal | Versi | Perubahan |
| :--- | :--- | :--- |
| 21 Des 2026 | 0.1.0 | Dokumen awal. |
| 21 Des 2026 | 0.1.1 | Menambahkan `create-quoravel` dan starter ke scope, FR-09, US-09/US-10, verifikasi NFR, keputusan lisensi MIT, serta OQ dengan pemilik dan target keputusan. |