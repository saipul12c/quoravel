# Architecture Specification — Quoravel Ecosystem

**Versi Dokumen:** 0.2.0 (Beta)  
**Status:** Current Beta Architecture (`v0.2.0-beta.3`, disiapkan)  
**Tanggal Pembaruan:** 23 Desember 2026  
**Repositori:** [github.com/saipul12c/quoravel](https://github.com/saipul12c/quoravel)  
**Lisensi:** MIT  
**Dokumen Terkait:** [`PRD.md`](PRD.md), [`PROGRESS.md`](PROGRESS.md)  

---

> Riwayat versi: `0.1.0-beta.1` adalah beta pertama. Baseline source terbaru adalah `0.2.0-beta.3` (belum dipublikasikan); versi npm terakhir yang terbit adalah `0.2.0-beta.2`. Seluruh paket tetap beta dan belum stable. Untuk publikasi dan pemeriksaan registry, ikuti [Panduan Rilis](RELEASE.md).

## 1. Filosofi Arsitektur
Arsitektur **Quoravel** dibangun di atas empat prinsip rekayasa utama:
1. **Modular Monorepo dengan Kontrak Ketat:** Setiap subsistem berdiri sebagai paket terpisah yang berkomunikasi melalui antarmuka abstrak (`@quoravel/contracts`), mencegah *circular dependency*.
2. **Fine-Grained Reactivity di UI:** Menghindari overhead *Virtual DOM* penuh dengan melacak dependensi reaktif langsung pada level *node* DOM dan *signal*.
3. **Request Lifecycle Deterministik:** Setiap permintaan HTTP melalui alur yang dapat diprediksi, diaudit, dan diintersepsi dari *entry point* hingga *response serialization*.
4. **Security-by-Default:** Mekanisme pertahanan (CSRF, sanitasi XSS, validasi input, *parameterized SQL*) tertanam di lapisan fondasi, bukan sekadar opsi tambahan.

> Keputusan arsitektur (ADR) dicatat di [`PROGRESS.md`](PROGRESS.md) §3 hingga direktori `docs/adr/` tersedia.

---

## 2. Struktur Repositori (Monorepo Layout)

```text
quoravel/
├── .github/
│   └── workflows/
│       ├── ci.yml            # Lint, typecheck, test, dan build seluruh workspace
│       └── publish-beta.yml # Otomatisasi test, build, dan publikasi versi 0.2.0-beta
├── packages/
│   ├── contracts/          # @quoravel/contracts (Interfaces & Type definitions)
│   ├── core/               # @quoravel/core (IoC Container, App Lifecycle, Config)
│   ├── http/               # @quoravel/http (Router, Request, Response, Middleware)
│   ├── orm/                # @quoravel/orm (Query Builder, Models, Migrations, Drivers)
│   ├── ui/                 # @quoravel/ui (Signals, Renderer, SSR, Hydration)
│   ├── bridge/             # @quoravel/bridge (Type-safe RPC, Shared Validation)
│   ├── security/           # @quoravel/security (Auth, Hashing, Encryption, CSRF)
│   ├── cli/                # @quoravel/cli (Perintah `quora`, Dev Server, Bundler)
│   └── create-quoravel/    # create-quoravel (Pembungkus `npx create-quoravel@beta`)
├── starters/
│   └── default-app/        # Templat proyek standar hasil `quora new`
├── docs/                   # Dokumentasi resmi, quickstart, API reference, dan ADR
├── benchmarks/             # Pengujian performa HTTP, ORM, dan UI rendering
├── .changeset/             # Konfigurasi Changesets untuk versi lockstep
├── .editorconfig
├── .gitignore
├── .npmrc
├── docker-compose.yml      # PostgreSQL lokal untuk test integrasi
├── eslint.config.js        # ESLint flat config
├── prettier.config.js      # Format Prettier
├── LICENSE                 # Lisensi MIT
├── README.md               # Ikhtisar ekosistem & tautan dokumentasi
├── CONTRIBUTING.md         # Panduan kontribusi & alur PR
├── SECURITY.md             # Kebijakan pelaporan kerentanan
├── CODE_OF_CONDUCT.md      # Standar komunitas
├── CHANGELOG.md            # Riwayat rilis (dikelola Changesets)
├── package.json            # Konfigurasi workspace (pnpm workspaces)
├── pnpm-workspace.yaml     # Cakupan workspace `packages/*` dan `starters/*`
└── tsconfig.base.json      # Konfigurasi dasar TypeScript strict mode
```

> Ekosistem paket kini mencakup fondasi (`kernel`, `container`, `config`, `events`, `hooks`), backend (`router`, `middleware`, `api`, `database`, `auth`, `authorization`, `validation`), frontend (`forms`, `client`, `state`, `router-client`), dan operasional (`testing`, `logger`, `cache`, `queue`, `realtime`) selain paket inti yang tampil pada diagram di atas. Daftar lengkap dan starter `create-*` ada di [`PACKAGES.md`](PACKAGES.md).

### 2.1. Aturan Dependensi Antar Paket

| Paket | Boleh Bergantung Pada | Catatan |
| :--- | :--- | :--- |
| `contracts` | — | Nol dependensi `@quoravel/*`; hanya tipe dan kontrak. |
| `core` | `contracts` | Container, lifecycle, dan konfigurasi dasar. |
| `http` | `core`, `contracts` | Router, request/response, dan middleware pipeline. |
| `ui` | `contracts` | Wajib berjalan di browser dan server; dilarang mengimpor `node:*`. |
| `bridge` | `contracts`, `ui`, `http`, `core` | Skema validasi dipakai klien dan server. |
| `orm` | `core`, `contracts` | Driver database tidak bocor ke paket lain. |
| `security` | `core`, `http`, `contracts` | Middleware CSRF/sesi membutuhkan `http`. |
| `cli` | Seluruh paket inti | Konsumen akhir; dilarang diimpor oleh paket lain. |
| `create-quoravel` | `cli`, `starters/default-app` | Pembungkus scaffold; tidak boleh diimpor oleh paket lain. |
| `starters/default-app` | Paket publik `@quoravel/*` | Tidak boleh mengimpor source internal langsung. |

* Grafik dependensi harus **asiklik**; verifikasi otomatis dengan `madge --circular` di CI.
* `contracts` adalah *leaf package*: tidak boleh mengimpor paket `@quoravel/*` lain.
* `ui` harus *isomorphic* (tanpa API Node.js) agar dapat dipakai saat SSR dan di browser.
* Seluruh paket yang dipublikasikan (`@quoravel/*` dan `create-quoravel`) mengikuti versi **lockstep**; `starters/default-app` tidak dipublikasikan terpisah.

---

## 3. Diagram Alur Sistem (High-Level Architecture)

```text
+-----------------------------------------------------------------------+
|                           CLIENT (BROWSER)                            |
|  +-----------------------+       +---------------------------------+  |
|  |   @quoravel/ui        | <---> |   @quoravel/bridge (Client)     |  |
|  | (Signals & DOM Nodes) |       | (RPC Caller & Client Validator) |  |
|  +-----------------------+       +---------------------------------+  |
+-------------------------------------------|---------------------------+
                                            | HTTP / JSON / Stream
                                            v
+-----------------------------------------------------------------------+
|                           SERVER (RUNTIME)                            |
|  +-----------------------------------------------------------------+  |
|  |                     @quoravel/http (Pipeline)                   |  |
|  |  [Sec Headers] -> [Session] -> [CSRF] -> [Auth] -> [Router]     |  |
|  +-----------------------------------------------------------------+  |
|                    |                               |                  |
|                    v                               v                  |
|  +---------------------------------+  +----------------------------+  |
|  |   @quoravel/bridge (Server)     |  |   SSR Renderer             |  |
|  | (Action Handler & Schema Guard) |  | (@quoravel/ui Server)      |  |
|  +---------------------------------+  +----------------------------+  |
|                    |                                                  |
|                    v                                                  |
|  +-----------------------------------------------------------------+  |
|  |               @quoravel/core (IoC Service Container)            |  |
|  +-----------------------------------------------------------------+  |
|                    |                               |                  |
|                    v                               v                  |
|  +---------------------------------+  +----------------------------+  |
|  |        @quoravel/orm            |  |   @quoravel/security       |  |
|  | (Query Builder & DB Drivers)    |  | (Crypto, Hash, Guard)      |  |
|  +---------------------------------+  +----------------------------+  |
+-----------------------------------------------------------------------+
```

### 3.1. Alur Server Action (Bridge RPC)

```text
[UI Component] --action(param)--> [Bridge Client]
                                      | 1. validasi skema input
                                      v
                          fetch POST /_quoravel/rpc/<hash>
                          (JSON + header X-CSRF-Token)
                                      |
                                      v
[HTTP Pipeline: Security Headers -> Session -> CSRF -> Auth -> Router]
                                      |
                                      v
[Bridge Server: cocokkan hash -> validasi ulang -> handler]
                                      |
                 +--------------------+--------------------+
                 v                                         v
        { ok: true, data }                       { ok: false, error }
                 |                                         |
                 v                                         v
       signal UI diperbarui                   error per-field dipetakan ke UI
```

* Hash rute dihitung dari identitas action (nama + berkas), bukan dari isi parameter.
* Validasi wajib berjalan dua kali: di klien untuk UX dan di server sebagai otoritas.
* Respons error menggunakan envelope yang sama dengan error HTTP (§7.2).

---

## 4. Desain Detail Subsistem

### 4.1. `@quoravel/core` (IoC Container & Lifecycle)
* **Service Container:** Menggunakan `Map<Token, BindingDefinition>` untuk menyimpan pendaftaran layanan. Mendukung siklus hidup `transient`, `singleton`, dan `scoped`.
* **Application Bootstrapping:**
  1. `registerBaseBindings()`: Mendaftarkan instans `Application` dan `Container`.
  2. `loadEnvironment()`: Memuat konfigurasi dari berkas `.env`.
  3. `registerProviders()`: Memanggil metode `register()` pada seluruh *Service Provider*.
  4. `bootProviders()`: Memanggil metode `boot()` setelah seluruh layanan terdaftar.

### 4.2. `@quoravel/http` (Routing & Middleware)
* **Radix Tree Router:** Pencocokan rute dalam kompleksitas waktu $O(k)$ (di mana $k$ adalah panjang segmen URL).
* **Middleware Onion Model:**
  ```ts
  type Middleware = (ctx: HttpContext, next: () => Promise<Response>) => Promise<Response>;
  ```

### 4.3. `@quoravel/ui` (Reactive Engine & SSR)
* **Reactivity Primitives:** `signal(initialValue)`, `computed(fn)`, `effect(fn)`, dan `batch(fn)`.
* **Model Komponen:** `defineComponent({ props, setup })` yang mengembalikan fungsi render; *lifecycle* minimal `onMount` dan `onUnmount`; kontrol alur bawaan `Show` dan `For`; event handler terikat langsung ke node DOM.
* **Styling:** CSS global dari `resources/styles` pada `starters/default-app`; strategi styling lanjutan masih OQ-10.
* **Escaping & Keamanan:** Teks dan atribut di-escape otomatis. HTML mentah hanya melalui opt-in eksplisit dan didokumentasikan sebagai berisiko. State SSR diserialisasi sebagai JSON di `<script type="application/json" id="__QUORAVEL_STATE__">` dengan `<`, `>`, `&`, U+2028, dan U+2029 di-escape.
* **SSR & Hydration:** Server menghasilkan HTML beserta *serialized state*, lalu klien menautkan reaktivitas tanpa merender ulang seluruh DOM. Ketidakcocokan markup dicatat sebagai peringatan di pengembangan dan diperbaiki di klien pada produksi; streaming SSR masih OQ-02.
* **Isomorphic:** Tidak boleh mengimpor `node:*`; akses DOM hanya setelah hydration/mount.

### 4.4. `@quoravel/bridge` (End-to-End Type-Safe RPC)
* Pengembang mendefinisikan *Server Action* dengan `defineAction({ input: schema, output?: schema, middleware?: Middleware[], handler })` yang otomatis terkompilasi menjadi rute internal `/_quoravel/rpc/<hash>` di sisi server dan pemanggilan `fetch` tervalidasi di sisi klien.
* **Hash action:** Potongan `SHA-256` dari identitas action (nama + path relatif berkas), dihitung saat build. Hash bukan rahasia dan bukan mekanisme otorisasi.
* **Kontrak wire:** `POST /_quoravel/rpc/<hash>` dengan `Content-Type: application/json` dan header `X-CSRF-Token`. Sukses: `{ ok: true, data }`. Gagal: `{ ok: false, error: { code, message, fields?, requestId } }` dengan status HTTP sesuai §7.2.
* **Otorisasi:** Tidak ada otorisasi implisit. Action yang sensitif wajib mendeklarasikan `middleware` (mis. `auth`) atau memeriksa guard di handler. Otorisasi berbasis peran/policy ditunda ke `v0.2.0`.
* **Validasi:** Skema yang sama dipakai klien dan server; pustaka validasi diputuskan pada OQ-09.
* **Client:** Pemanggilan klien dihasilkan dari manifest action saat build sehingga parameter dan hasil terinferensi.

### 4.5. `@quoravel/orm` & `@quoravel/security`
* **ORM:** Pemisahan *Driver Layer* (koneksi, transaksi, pooling), *Grammar Layer* (dialek SQL per driver), *Query Builder* berparameter, dan *Model Layer*. Driver bawaan: SQLite (`better-sqlite3`) dan PostgreSQL (`pg`). Seluruh nilai dinamis melewati parameter binding; tidak ada interpolasi string SQL.
* **Migrasi:** Berkas migrasi TypeScript dengan pasangan `up`/`down`, dilacak pada tabel `_quoravel_migrations`, dijalankan via `quora migrate` (dan `migrate:rollback`). PostgreSQL memakai advisory lock agar dua proses tidak menjalankan migrasi bersamaan.
* **CSRF:** Token per-sesi (double-submit cookie) dengan header `X-CSRF-Token` atau field `_token`; token diputar setelah login/logout dan divalidasi pada seluruh metode mutasi. Middleware sesi wajib berjalan sebelum validasi CSRF (§7.1).
* **Password hashing:** `Argon2id` melalui modul native `argon2`; verifikasi konstan-waktu dan *rehash* otomatis saat parameter berubah.
* **Enkripsi & cookie:** `AES-256-GCM` dengan IV acak + auth tag untuk enkripsi simetris; HMAC-SHA256 untuk *signed cookie*. Kunci berasal dari `APP_KEY` dan tidak pernah ditulis ke log. Rotasi kunci didukung dengan `APP_PREVIOUS_KEYS` (dekripsi memakai kunci lama, enkripsi selalu memakai kunci aktif).
* **Sesi:** Cookie produksi bernama `__Host-quoravel_session` (fallback `quoravel_session` di dev HTTP) dengan `HttpOnly`, `SameSite=Lax`, `Secure`, `Path=/`, dan tanpa `Domain`. ID sesi dirotasi saat login/logout, token CSRF ikut diputar, kedaluwarsa dapat dikonfigurasi, dan penyimpanan abstrak (`SessionStore`) menyediakan implementasi memory (dev) serta adapter database via ORM (produksi). Adapter Redis direncanakan pasca-beta.
* **Auth guard dasar:** Helper `auth()` untuk login/logout dan pengecekan status; otorisasi peran/policy lanjutan ditunda ke `v0.2.0`.

### 4.6. `@quoravel/contracts` (Kontrak & Tipe)

* Hanya berisi `interface`, `type`, dan konstanta token (mis. `TOKEN.Container`) tanpa logika runtime atau dependensi eksternal.
* Seluruh paket mengompilasi terhadap `contracts`; perubahan kontrak adalah *breaking change* yang wajib dicatat di `CHANGELOG.md`.
* Dilarang mengimpor paket `@quoravel/*` lain untuk menjaga bentuk *leaf dependency*.

### 4.7. `@quoravel/cli` (`quora`)

* **Perintah:** `new`, `dev`, `build`, `migrate`, `migrate:rollback`, `--version`, dan `--help`.
* **Dev server:** `node:http` + watcher `node:fs` untuk me-reload modul server dan menyegarkan klien saat berkas berubah (bukan HMR penuh pada beta). Aset klien dibundel inkremental dengan `esbuild`.
* **Build:** Menghasilkan `dist/server` (Node ESM) dan `dist/client` (aset ter-hash + manifest), dengan *tree-shaking* serta pemeriksaan anggaran ukuran bundel UI (`12 KB` gzip).
* **Scaffolding:** `quora new` dan `create-quoravel` menyalin `starters/default-app`, mengganti nama paket, dan tidak memasang dependensi otomatis sebelum konfirmasi pengguna. `create-quoravel` adalah pembungkus tipis yang mendistribusikan starter pada `npx create-quoravel@beta`.
* **Migrasi:** Memuat konfigurasi database pengguna lalu memanggil layanan migrasi dari `@quoravel/orm` dengan exit code yang tepat.

### 4.8. Ekstensi & Plugin

* Pada beta, ekstensi resmi dilakukan melalui `ServiceProvider` dan konfigurasi `quoravel.config.ts`.
* API plugin publik formal (`QuoravelPlugin`, registrasi perintah CLI, hook build) ditunda ke `v0.2.0`; field `plugins` pada konfigurasi belum menjadi kontrak stabil.

---

## 5. Registrasi, Pengemasan & Distribusi Paket (Beta `v0.1.0`)

Agar Quoravel dapat diinstal oleh pengguna secara publik (`npm install @quoravel/core@beta` atau melalui Composer), proyek harus melalui alur registrasi dan rilis berikut:

### 5.1. Fondasi Repositori Git
1. Repositori publik: `https://github.com/saipul12c/quoravel` (akun/organisasi GitHub yang menaungi proyek saat ini).
2. Sertakan `LICENSE` (MIT), `README.md`, `CONTRIBUTING.md`, `SECURITY.md`, dan `CODE_OF_CONDUCT.md` di *root*, serta `README.md` dan `CHANGELOG.md` di setiap direktori `packages/*`.
3. Seluruh paket yang dipublikasikan (`@quoravel/*` dan `create-quoravel`) memakai versi lockstep; `starters/default-app` tidak dipublikasikan terpisah.
4. Gunakan konvensi *Semantic Versioning Pre-release*: `0.2.0-beta.1`, `0.2.0-beta.2`, `0.2.0-beta.3`, dan seterusnya hingga siap menuju `1.0.0`.

### 5.2. Registrasi & Publikasi di npm (JavaScript / TypeScript)
1. **Amankan Scope Organisasi:**
   * Buat akun di `npmjs.com` dan aktifkan **Two-Factor Authentication (2FA)**.
   * Daftarkan organisasi **`quoravel`** agar seluruh paket menggunakan *namespace* resmi `@quoravel/*`.
2. **Konfigurasi Standar `package.json` Paket (Contoh `@quoravel/core`):**
   ```json
   {
     "name": "@quoravel/core",
     "version": "0.2.0-beta.3",
     "description": "Core IoC container and application lifecycle for Quoravel",
     "type": "module",
     "exports": {
       ".": {
         "types": "./dist/index.d.ts",
         "import": "./dist/index.js"
       }
     },
     "files": [
       "dist",
       "README.md",
       "CHANGELOG.md",
       "LICENSE"
     ],
     "publishConfig": {
       "access": "public",
       "tag": "beta"
     },
     "repository": {
       "type": "git",
       "url": "https://github.com/saipul12c/quoravel.git",
       "directory": "packages/core"
     },
     "license": "MIT"
   }
   ```
3. **Verifikasi & Publikasi:**
   * Jalankan `pnpm --filter @quoravel/core build` lalu periksa isi arsip dengan `npm pack --dry-run`.
   * Publikasikan dengan tag beta agar tidak ditandai sebagai rilis stabil (melalui GitHub Actions Trusted Publishing OIDC; npm menghasilkan provenance secara otomatis untuk publikasi yang memenuhi syarat):
     ```bash
     npm publish --access public --tag beta
     ```
   * Cara instalasi oleh pengguna:
     ```bash
     npm install @quoravel/core@beta
     ```

### 5.3. Registrasi Opsional di Packagist (Jika Menyediakan Adapter / Core PHP)
Apabila Quoravel juga merilis paket pendamping berbasis PHP (`quoravel/core`):
1. Sediakan berkas `composer.json` valid di repositori terpisah (*read-only split repo* dari monorepo):
   ```json
   {
     "name": "quoravel/core",
     "description": "Core framework components for Quoravel PHP",
     "type": "library",
     "license": "MIT",
     "autoload": {
       "psr-4": {
         "Quoravel\\Core\\": "src/"
       }
     },
     "minimum-stability": "beta",
     "require": {
       "php": "^8.2"
     }
   }
   ```
2. Buat Git tag rilis (`git tag v0.2.0-beta.3 && git push origin v0.2.0-beta.3`).
3. Daftarkan URL repositori GitHub (`https://github.com/saipul12c/quoravel`) di `packagist.org/packages/submit` dan aktifkan *GitHub Webhook* untuk sinkronisasi otomatis.
4. Cara instalasi oleh pengguna:
   ```bash
   composer require quoravel/core:^0.1@beta
   ```

### 5.4. Otomatisasi Rilis via CI/CD (GitHub Actions)
* Workflow `ci.yml` berjalan pada setiap PR: `install` → `lint` → `typecheck` → `test` (matriks Node 20/22, Linux & Windows) → `build`.
* Seluruh rilis versi `0.2.0-beta.*` dipicu oleh pembuatan *Git Tag* (`v0.2.0-beta.*`) melalui workflow `publish-beta.yml`.
* Alur pipeline rilis wajib menjalankan: `install` → `lint` → `test` → `build` → `npm publish --access public --tag beta`.
* Publikasi hanya boleh dilakukan dari repositori resmi `saipul12c/quoravel` dengan *environment protection* dan token granular.

### 5.5. Tata Kelola Repositori & Dokumentasi
* Berkas wajib di *root*: `README.md`, `LICENSE`, `CONTRIBUTING.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md`, dan `CHANGELOG.md`.
* Folder `docs/` memuat minimal: *quickstart*, panduan arsitektur, API reference, panduan migrasi, dan panduan rilis beta.
* Setiap paket `packages/*` wajib memiliki `README.md` sendiri (instalasi, contoh singkat, tautan API reference) dan entri `CHANGELOG.md`.
* Setiap perubahan API publik wajib menyertakan pembaruan dokumentasi dan entri `CHANGELOG.md` pada PR yang sama.
* Kontribusi mengikuti `CONTRIBUTING.md`: Conventional Commits, satu PR per perubahan terfokus, test + entri `CHANGELOG.md` wajib, dan review minimal satu maintainer.

### 5.6. Urutan Publikasi Paket

1. `@quoravel/contracts`
2. `@quoravel/core`, `@quoravel/ui`
3. `@quoravel/http`
4. `@quoravel/orm`, `@quoravel/security`
5. `@quoravel/bridge`
6. `@quoravel/cli`
7. `create-quoravel`

Setiap langkah diverifikasi dengan `npm view <paket>@<versi>` sebelum lanjut. Workflow `publish-beta.yml` menjalankan urutan ini secara otomatis.

---

## 6. Struktur Proyek Pengguna (Userland Application Structure)
Ketika pengguna menjalankan `npx create-quoravel@beta my-app` atau `quora new my-app`:

```text
my-app/
├── app/
│   ├── Actions/            # Server Actions (@quoravel/bridge)
│   ├── Http/
│   │   ├── Controllers/    # HTTP Controllers
│   │   └── Middleware/     # Custom Middleware
│   ├── Models/             # ORM Models
│   └── Providers/          # Application Service Providers
├── database/
│   ├── migrations/         # Berkas migrasi skema database
│   └── seeders/            # Data awal (seeder)
├── resources/
│   ├── ui/
│   │   ├── components/     # Komponen UI (@quoravel/ui)
│   │   ├── layouts/        # Tata letak halaman
│   │   └── pages/          # Halaman utama aplikasi
│   └── styles/             # Berkas CSS global
├── routes/
│   └── web.ts              # Definisi rute web dan grup middleware
├── config/
│   ├── app.ts              # Konfigurasi umum aplikasi
│   ├── database.ts         # Konfigurasi koneksi database
│   └── security.ts         # Pengaturan sesi, CORS, dan hashing
├── .env.example            # Templat variabel lingkungan
├── quoravel.config.ts      # Konfigurasi build, SSR, dan plugin
└── package.json
```

---

## 7. Operasional & Kualitas Rekayasa

### 7.1. Request Lifecycle

1. `server.ts` membuat `Application` dan `Container`.
2. `loadEnvironment()` memuat `.env`, lalu konfigurasi `config/*.ts` di-resolve (lihat 7.3).
3. Seluruh Service Provider menjalankan `register()`, kemudian `boot()`.
4. HTTP adapter menerima request dan membuat `HttpContext` (request, response, container scoped, session).
5. Pipeline global berjalan: security headers → resolusi sesi → validasi CSRF → auth guard → router mencocokkan rute → middleware grup → middleware rute.
6. Handler dipanggil: controller HTTP, server action (`@quoravel/bridge`), atau halaman SSR.
7. Response dinormalisasi; untuk halaman, SSR merender HTML beserta `__QUORAVEL_STATE__`.
8. Klien melakukan hydration: reaktivitas ditautkan ke DOM yang sudah ada tanpa render ulang penuh.
9. `terminate()` menjalankan cleanup: menutup transaksi DB yang terbuka, membersihkan container scoped, dan menulis log.

> Satu request menggunakan satu **scoped container**; binding `singleton` hidup selama proses server berjalan.
> Urutan middleware disengaja: token CSRF terikat pada sesi, sehingga sesi harus di-resolve sebelum validasi CSRF.

### 7.2. Error Handling

* Hierarki exception: `QuoravelError` (dasar) → `HttpException(status, code, message)`, `ValidationException(422)`, `NotFoundError(404)`, dan `SecurityException(403)`.
* Format error HTTP seragam:

  ```json
  {
    "error": {
      "code": "VALIDATION_ERROR",
      "message": "Input tidak valid",
      "fields": { "email": ["Email wajib diisi"] },
      "requestId": "req_01H..."
    }
  }
  ```

* Bridge RPC memakai envelope `{ ok: false, error }` dengan status HTTP yang sesuai; error validasi memuat detail per-field.
* Stack trace hanya dikirim ketika `APP_ENV !== 'production'`; di produksi pesan generik + `requestId` untuk korelasi log.
* Pada SSR, error komponen ditangkap renderer dan diganti fallback; detailnya dicatat ke log server.
* Katalog kode error minimum:

  | Kode | Status HTTP | Dipakai oleh |
  | :--- | :--- | :--- |
  | `VALIDATION_ERROR` | `422` | Bridge, form, ORM input |
  | `UNAUTHORIZED` | `401` | Auth guard, session |
  | `FORBIDDEN` | `403` | Otorisasi action, CSRF |
  | `CSRF_TOKEN_MISMATCH` | `403` | Middleware CSRF |
  | `NOT_FOUND` | `404` | Router, action hash tidak dikenal |
  | `METHOD_NOT_ALLOWED` | `405` | Router |
  | `RATE_LIMITED` | `429` | Rate limiter |
  | `INTERNAL_ERROR` | `500` | Fallback global |

### 7.3. Konfigurasi & Presedensi Lingkungan

Urutan prioritas (rendah → tinggi):
1. Nilai default paket.
2. Berkas `config/*.ts` yang di-commit.
3. Variabel `.env` (dimuat sekali saat bootstrap).
4. Environment variable proses.
5. Flag CLI (`quora dev --port 3000`).

* Rahasia (`APP_KEY`, kredensial DB) hanya boleh berasal dari `.env`/environment, tidak pernah di-commit.
* `quora build` membekukan konfigurasi ke artefak produksi; perubahan konfigurasi memerlukan build ulang.
* Variabel lingkungan inti:

  | Variabel | Wajib | Default | Keterangan |
  | :--- | :--- | :--- | :--- |
  | `APP_ENV` | Tidak | `development` | `development`, `test`, atau `production`. |
  | `APP_KEY` | Ya (produksi) | — | Kunci enkripsi/signing; tidak pernah di-commit. |
  | `APP_PREVIOUS_KEYS` | Tidak | kosong | Kunci lama untuk rotasi, dipisah koma. |
  | `APP_URL` | Ya | `http://localhost:3000` | Basis URL absolut. |
  | `PORT` | Tidak | `3000` | Port HTTP server. |
  | `DB_CONNECTION` | Tidak | `sqlite` | `sqlite` atau `postgres`. |
  | `DB_URL` | Ya jika `postgres` | — | URL koneksi database. |
  | `SESSION_DRIVER` | Tidak | `memory` (dev) / `database` (produksi) | Penyimpanan sesi. |
  | `TRUSTED_PROXIES` | Tidak | kosong | Daftar IP/CIDR proxy tepercaya. |
  | `LOG_LEVEL` | Tidak | `info` | `debug`, `info`, `warn`, atau `error`. |

### 7.4. Testing, Benchmark & CI

| Lapisan | Perkakas | Cakupan |
| :--- | :--- | :--- |
| Unit | Vitest | Container, router, signals, query builder, security utilities, bridge validation. |
| Integrasi | Vitest + HTTP in-memory | Lifecycle request, middleware (Session → CSRF), migrasi, bridge, PostgreSQL & SQLite. |
| E2E | Playwright (Chromium & Firefox) | SSR + hydration, form/action, alur scaffold aplikasi contoh. Safari dan Edge diuji manual pada QA gate. |
| Aksesibilitas | `axe-core` + checklist keyboard manual | Komponen inti dan `starters/default-app`; target `WCAG 2.2 AA`. |
| Benchmark | Skrip di `benchmarks/` | Cold start core, pencocokan radix router, query ORM, render UI; dibandingkan dengan anggaran PRD §5. |

* CI: matriks `ubuntu-latest` + `windows-latest`, Node `20` & `22`, service PostgreSQL 14; gerbang coverage `75%`, anggaran bundel UI `12 KB`, serta pemeriksaan `publint` dan `@arethetypeswrong/cli`.
* Workflow publikasi hanya berjalan dari tag `v0.2.0-beta.*` dengan Trusted Publishing OIDC dan environment protection; npm otomatis menghasilkan provenance untuk publikasi yang memenuhi syarat.

### 7.5. Build Toolchain & Standar Kode

* Workspace: `pnpm` dengan `pnpm-workspace.yaml`; Node.js `>= 20`; TypeScript `5.x`.
* Versi & rilis: Changesets untuk lockstep versioning; `CHANGELOG.md` root dihasilkan otomatis.
* Format & konfigurasi: ESLint flat config (`eslint.config.js`), Prettier (`prettier.config.js`), `.editorconfig`, dan `.npmrc` kompatibel pnpm.
* `tsconfig.base.json`: `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, target `ES2022`, modul `ESNext`, resolusi `Bundler`.
* Setiap paket dibangun dengan `tsup` (esbuild) menjadi ESM (`dist/index.js`) + deklarasi (`dist/index.d.ts`) + source map.
* Lint: ESLint + Prettier; validasi paket dengan `publint` dan `@arethetypeswrong/cli`.
* Tidak ada output CommonJS pada `0.1.x`.

### 7.6. Deployment & Runtime Produksi

* `quora build` menghasilkan `dist/server/index.js` dan `dist/client/*`.
* Produksi: `node dist/server/index.js` di belakang reverse proxy (Nginx/Caddy) dengan TLS; konfigurasi via environment variable. Aset `dist/client/*` dilayani reverse proxy atau middleware statis dengan cache immutable untuk berkas ber-hash.
* Runtime yang didukung hanya Node.js; edge/Deno/Bun belum didukung pada beta.
* SQLite cocok untuk single-node; PostgreSQL untuk multi-node. Session store memory tidak boleh dipakai pada multi-instance.
* Tidak ada *managed hosting* pada beta; deployment dilakukan sendiri oleh pengguna.
* **Graceful shutdown:** pada `SIGTERM`/`SIGINT`, server berhenti menerima koneksi baru, menyelesaikan request berjalan maksimal 10 detik, menutup pool database, lalu keluar dengan kode `0`. Readiness health check gagal lebih dulu agar load balancer berhenti mengirim trafik.
* **Streaming response:** `ReadableStream`/Node stream didukung untuk unduhan dan SSE; streaming SSR masih OQ-02.

### 7.7. Strategi Versi & Rilis

* Seluruh paket yang dipublikasikan (`@quoravel/*` dan `create-quoravel`) memakai versi **lockstep (fixed)** selama `0.x`, dikelola dengan Changesets.
* Format versi: `0.2.0-beta.N`; tag git `v0.2.0-beta.N`; dist-tag npm `beta` (dan `latest` hanya untuk rilis stabil).
* Perubahan *breaking* dicatat di `CHANGELOG.md` dan dinaikkan minimal minor selama `0.x`.
* Rilis stabil `1.0.0` hanya setelah audit keamanan, benchmark penuh, dan pembekuan API publik.

### 7.8. Observability & Logging

* Logger internal terikat pada container dengan level `debug`, `info`, `warn`, `error`; rahasia (`APP_KEY`, password, token sesi/CSRF, isi cookie) diredaksi sebelum ditulis.
* Output JSON terstruktur di produksi dan format ramah-baca di pengembangan; setiap baris log memuat `requestId`.
* Middleware timing opsional mengukur durasi request; tidak ada SDK APM eksternal pada beta.
* Hook `onRequest` dan `onError` disediakan untuk integrasi monitoring di masa depan; endpoint `GET /_quoravel/health` mengembalikan status dan versi.

### 7.9. Model Keamanan

| Lapisan | Kebijakan Beta |
| :--- | :--- |
| Security headers | CSP baseline `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'`. Dev melonggarkan `connect-src` untuk HMR. |
| CORS | Nonaktif secara default; allowlist eksplisit di `config/security.ts` bila API dipakai lintas origin. |
| Rate limiting | Default `60` request/menit per IP untuk `/_quoravel/rpc/*` dan endpoint auth; dapat dikonfigurasi; adapter memory untuk dev, dan pada beta batas berlaku per-instance (adapter bersama menyusul pasca-beta). |
| Batas body | `1 MB` default; parser bawaan hanya `application/json` dan `application/x-www-form-urlencoded`; dapat dikonfigurasi; multipart tidak didukung pada beta. |
| Trusted proxy | `TRUSTED_PROXIES` kosong secara default; `X-Forwarded-*` diabaikan kecuali berasal dari proxy tepercaya. |
| XSS | Escaping teks/atribut, opt-in HTML mentah, escaping state SSR, CSP tanpa `unsafe-inline`. |
| SQL injection | Seluruh nilai dinamis melewati parameter binding. |
| Cookie | Prefiks `__Host-` di produksi; `HttpOnly`, `Secure`, `SameSite=Lax`; tanpa `Domain`. |
| Rahasia | `APP_KEY` dan kredensial hanya dari environment; log diredaksi. |

### 7.10. Kebijakan Dependensi

* `contracts`, `core`, `http`, dan `ui` tidak membawa dependensi runtime eksternal; hanya Node.js built-in (khusus server) dan Web API standar.
* `orm` memakai driver sebagai *peer dependency* opsional (`better-sqlite3`, `pg`); driver dimuat malas sesuai konfigurasi.
* `security` memakai `argon2` sebagai *peer dependency* opsional dengan peringatan jelas bila tidak terpasang.
* `bridge` hanya bergantung pada paket workspace; pustaka validasi (OQ-09) harus berukuran kecil dan tree-shakeable.
* `cli` boleh memakai `esbuild`; `create-quoravel` harus minim dependensi dan tidak memasang dependensi proyek pengguna tanpa konfirmasi.
* Native module wajib memiliki prebuilt binary untuk Windows, macOS, dan Linux pada Node 20/22, atau jalur instalasi build tools yang didokumentasikan.
* Dependensi baru pada paket runtime wajib melalui review maintainer dan dicatat di `CHANGELOG.md`.

---

## 8. Glossary

| Istilah | Definisi |
| :--- | :--- |
| **Monorepo** | Satu repositori yang menampung banyak paket dalam satu workspace. |
| **IoC Container** | Kontainer yang mendaftarkan dan me-resolve dependensi otomatis. |
| **Service Provider** | Kelas yang mendaftarkan binding dan logika *boot* pada lifecycle aplikasi. |
| **Radix Tree** | Struktur pohon untuk pencocokan rute per segmen URL. |
| **Middleware** | Lapisan fungsi yang mengintersepsi request/response di sekitar handler. |
| **Signal** | Nilai reaktif yang memberi tahu dependensinya saat berubah. |
| **Computed** | Nilai turunan malas yang di-cache hingga dependensinya berubah. |
| **Effect** | Fungsi sampingan yang dijalankan ulang saat dependensi reaktifnya berubah. |
| **SSR** | *Server-Side Rendering*: HTML dihasilkan di server. |
| **Hydration** | Menautkan reaktivitas klien ke markup SSR tanpa render ulang penuh. |
| **Bridge / Server Action** | Lapisan RPC tipe-aman dari komponen UI ke fungsi server. |
| **Scoped Container** | Container yang hidup selama satu request, dibersihkan setelahnya. |
| **Parameterized Query** | Query SQL dengan nilai dikirim terpisah sebagai parameter. |
| **Migration** | Skrip berversi perubahan skema (`up`/`down`). |
| **CSRF** | *Cross-Site Request Forgery*; ditangkal dengan token per-sesi. |
| **Argon2id** | Algoritma hashing password *memory-hard*. |
| **AES-256-GCM** | Enkripsi simetris terautentikasi dengan kunci 256-bit. |
| **dist-tag** | Label versi npm seperti `beta` atau `latest`. |
| **Provenance** | Bukti asal artefak npm yang diterbitkan dari CI. |
| **Lockstep Versioning** | Semua paket dalam monorepo memakai nomor versi yang sama. |
| **CSP** | *Content Security Policy*: header yang membatasi sumber skrip, gaya, dan koneksi browser. |
| **Rate Limiting** | Pembatasan jumlah request per klien dalam jendela waktu tertentu. |
| **Graceful Shutdown** | Penghentian server dengan menyelesaikan request berjalan sebelum keluar. |
| **create-quoravel** | Paket pembungkus `npx` untuk membuat proyek Quoravel dari starter. |
| **Peer Dependency** | Dependensi yang disediakan oleh proyek pengguna, bukan dipasang paksa oleh paket. |

---

## 9. Riwayat Dokumen

| Tanggal | Versi | Perubahan |
| :--- | :--- | :--- |
| 21 Des 2026 | 0.1.0 | Dokumen awal. |
| 21 Des 2026 | 0.1.1 | Menambahkan `create-quoravel` ke layout, urutan middleware Session → CSRF, spesifikasi UI/bridge/sesi, katalog error, tabel env, model keamanan, kebijakan dependensi, graceful shutdown, dan keputusan lisensi MIT. |