# Panduan Validasi Ekosistem

Panduan ini menjelaskan pemeriksaan otomatis dan manual sebelum rilis Quoravel beta. Baseline source repository adalah `0.2.0-beta.3` (disiapkan, belum dipublikasikan); versi npm terakhir yang sudah terbit adalah `0.2.0-beta.2`. Beta pertama `0.1.0-beta.1` disimpan sebagai riwayat. Semua paket masih beta.

## Pemeriksaan otomatis

Jalankan dari root repository:

```sh
pnpm install --frozen-lockfile
pnpm check:versions
pnpm lint
pnpm typecheck
pnpm check:cycles
pnpm test
pnpm test:coverage
pnpm build
pnpm check:publint
pnpm check:types
pnpm check:pack
pnpm --filter default-app build
pnpm test:e2e
pnpm test:release-smoke
```

- `check:versions` memastikan root, seluruh paket publik, dan starter memakai versi lockstep yang sama.
- `publint` memeriksa metadata paket dan entry point.
- `attw` memeriksa kompatibilitas deklarasi TypeScript untuk konsumen ESM.
- `npm pack --dry-run` memeriksa file yang masuk ke arsip paket.
- Build starter dan release smoke lokal memvalidasi workspace/tarball lokal, bukan unduhan dari npm registry.

## Pemeriksaan pasca-publikasi registry

Setelah workflow tag beta selesai, periksa seluruh paket menggunakan `npm view <package> dist-tags version`. Pastikan versi cocok dengan tag, dist-tag `beta` menunjuk ke versi rilis, dan `latest` tidak menunjuk ke beta.

Kemudian instal semua paket dan `create-quoravel@beta` pada direktori sementara yang bersih. Buat aplikasi baru dari registry, pasang dependensi, jalankan build dan migrasi, boot server, serta verifikasi health endpoint dan halaman SSR.

Jangan tandai registry gate selesai sebelum ada bukti aktual dari npm CLI/registry dan run workflow yang sesuai. Workflow publikasi juga menjalankan `scripts/registry-smoke.mjs` pada scaffold yang benar-benar dipasang dari npm untuk memeriksa health endpoint, kecocokan versi, dan SSR.

## Gerbang manual

Sebelum publikasi, verifikasi:

1. Scope npm dan nama paket dimiliki publisher yang tepat.
2. GitHub Environment `npm-publish`, token/trusted publishing, dan provenance benar.
3. Instalasi bersih dapat mengunduh `create-quoravel@beta` dari npm.
4. Aplikasi hasil scaffold dapat install, build, migrate, start, merespons request, dan shutdown.
5. Navigasi keyboard dan browser yang didukung telah diuji dan dicatat.
6. Deployment produksi menggunakan secret unik, cookie aman, dan database yang didukung.

Jangan pernah merekam nilai secret dalam log CI atau repository.
