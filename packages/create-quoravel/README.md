# create-quoravel

Pembungkus `npx` untuk membuat proyek **full-stack** Quoravel (backend + frontend) dalam satu perintah.

## Instalasi

```bash
npm install create-quoravel@beta
```

## Contoh

```bash
npx create-quoravel@beta my-app
cd my-app
npm install
npx quora migrate
npx quora dev
```

Proyek hasil scaffold memuat server HTTP, rute, ORM, sesi/CSRF, halaman SSR `@quoravel/ui`, dan hydration island di sisi klien.

## Pilihan stack

Semua preset (`create-quoravel-*`) menerima flag stack:

```bash
npx create-quoravel-crm@beta my-crm            # full-stack (default)
npx create-quoravel-crm@beta my-crm --frontend # hanya frontend
npx create-quoravel-crm@beta my-crm --backend  # hanya backend
```

`--frontend`/`--backend` memakai template `create-quoravel-frontend`/`create-quoravel-backend` bila tersedia, atau starter `starters/frontend-app`/`starters/backend-app` di dalam monorepo. Stack tercatat di `quoravel.preset.json`.

> **Status preset:** tidak semua paket `create-quoravel-*` menghasilkan aplikasi domain yang sudah lengkap. Sebagian preset masih memakai `default-app` generik dan hanya menambahkan metadata/daftar target fitur. Hasil scaffold sekarang mencatat `implementationStatus` di `quoravel.preset.json` dan memberi peringatan di README hasil generate. `preset-metadata-only` berarti fitur domain belum dibuat otomatis; `starter-backed` berarti tersedia starter khusus, tetapi tetap beta dan memerlukan konfigurasi/integrasi lanjutan.

## Keluarga starter

| Paket | Menghasilkan |
| :--- | :--- |
| `create-quoravel` | Aplikasi full-stack lengkap. |
| `create-quoravel-cli` | Installer CLI `quora` ke proyek yang ada. |
| `create-quoravel-frontend` | Frontend saja (SSR + island). |
| `create-quoravel-backend` | Backend saja (API JSON). |
| `create-quoravel-admin` | Dashboard admin. |
| `create-quoravel-auth` | Sistem autentikasi. |
| `create-quoravel-api` | REST API dengan token. |
| `create-quoravel-saas` | Starter SaaS (tim, billing). |
| `create-quoravel-ecommerce` | Toko online full-stack. |
| `create-quoravel-blog` | Blog + admin editor. |
| `create-quoravel-telwincss` | Frontend dengan Telwin CSS 4.3.0. |

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
