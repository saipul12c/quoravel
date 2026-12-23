# Integrasi Paket, Preset & Starter

Dokumen ini menjelaskan perbedaan artefak Quoravel dan cara mengombinasikannya.

## 1. Dua jenis artefak

| Artefak | Lokasi | Dipublikasikan? | Cara pakai |
| :--- | :--- | :--- | :--- |
| Template starter | `starters/*` | Tidak (private) | Dijalankan di workspace (`pnpm --filter <starter> dev`) atau disalin oleh `create-*`. |
| Paket framework | `packages/<nama>` (`@quoravel/*`) | Ya | `npm install @quoravel/<nama>@beta` lalu diimpor. |
| Paket preset | `packages/create-quoravel-*` | Ya | `npx create-quoravel-<preset>@beta my-app`. |

Karena starter bukan paket npm, menambah preset **tidak** menambah folder di `starters/`: preset memakai ulang template full-stack `create-quoravel` dan menuliskan metadata domainnya ke `quoravel.preset.json`.

## 2. Saling melengkapi

Semua paket memakai versi lockstep `0.2.0-beta.3`, tidak ada nama yang bertabrakan, dan grafik dependensi asiklik - sehingga satu aplikasi dapat memasang banyak paket sekaligus:

```bash
npm install @quoravel/ui @quoravel/forms @quoravel/state @quoravel/charts
npm install @quoravel/http @quoravel/router @quoravel/validation @quoravel/queue
```

- **Frontend:** `@quoravel/ui`, `forms`, `state`, `router-client`, `client`, `charts`, `tables`, `i18n`, `design-system`, ...
- **Backend:** `@quoravel/http`, `router`, `middleware`, `validation`, `api`, `auth`, `authorization`, `database`, `orm`, `events`, `queue`, `cache`, `realtime`, ...

Paket dipasang ke aplikasi (hasil scaffold atau proyek sendiri), bukan ke folder starter.

## 3. Menambah frontend atau backend

Template full-stack sudah memuat keduanya (`server.ts` + `routes/` untuk backend; `resources/ui/` + `client.ts` untuk frontend). Untuk memilih salah satu stack:

```bash
npx create-quoravel-crm@beta my-crm            # full-stack
npx create-quoravel-crm@beta my-crm --frontend # frontend saja
npx create-quoravel-crm@beta my-crm --backend  # backend saja
```

Di dalam monorepo, `--frontend` memakai `starters/frontend-app` dan `--backend` memakai `starters/backend-app`. Setelah publikasi, flag ini memakai template `create-quoravel-frontend`/`create-quoravel-backend` bila terpasang; jika tidak, jalankan paket tersebut secara langsung:

```bash
npx create-quoravel-frontend@beta my-frontend
npx create-quoravel-backend@beta my-backend
```

## 4. Menambah bagian pada aplikasi yang sudah ada

1. Tambahkan paket ke `package.json` (atau `npm install @quoravel/<nama>@beta`).
2. Frontend: impor di `client.ts`/komponen `resources/ui`.
3. Backend: impor di `server.ts`, service provider, atau `routes/web.ts`.
4. Jalankan `npx quora dev` (dan `npx quora migrate` bila menambah tabel).

Contoh: menambah grafik di halaman admin dan antrean di server.

```ts
// resources/ui/pages/dashboard.ts
import { charts } from '@quoravel/charts';

// server.ts
import { createQueue } from '@quoravel/queue';
app.instance('queue', createQueue());
```

## 5. Menambah template starter baru

1. Buat folder `starters/<nama>` sebagai paket workspace private (versi lockstep).
2. Daftarkan pemetaannya di `scripts/sync-template.mjs`.
3. Buat paket `create-quoravel-<nama>` yang memakai `scaffold({ starterName: '<nama>' })`.
4. (Opsional) tambahkan overlay/preset pada `bin/index.js`.

Dengan begitu template tetap menjadi satu sumber kebenaran, dan paket `create-*` hanya mendistribusikannya.
