# Audit QA & Perbaikan — Quoravel 0.2.0-beta.3

Dokumen ini mencatat perbaikan dalam PR audit beta.3 dan batas verifikasi yang masih terbuka. Semua paket tetap berstatus beta.

## Perbaikan dalam PR ini

### Backup
- Payload setiap sumber disimpan terpisah melalui BackupArchive.files.
- Restore mencocokkan nama sumber dengan nama sink, bukan mengirim payload gabungan ke setiap sink.
- Nama sumber/sink duplikat dan sink yang tidak lengkap/tidak cocok ditolak.
- Arsip lama tetap kompatibel untuk restore satu sink; restore arsip lama ke banyak sink ditolak untuk mencegah kerusakan data.
- Ditambahkan regression test untuk multi-sumber, arsip lama, checksum, validasi sink, dan retensi.

### Rate limiter
- Validasi kapasitas, refill, window, biaya konsumsi, dan timestamp clock sebagai angka finite.
- Biaya di atas kapasitas bucket ditolak agar tidak menghasilkan waktu retry yang mustahil.
- Ditambahkan test refill, isolasi key, reset, konfigurasi invalid, dan header.

### ORM QueryBuilder
- Overload where dan orWhere menggunakan jumlah argumen untuk membedakan shorthand dan operator eksplisit.
- Nilai undefined yang diberikan secara eksplisit tetap dikirim sebagai parameter SQL.
- Ditambahkan regression test untuk overload dua dan tiga argumen.

## Lockfile workspace
Lockfile harus mencakup semua importer aktif dari 250 workspace project. Workflow audit sementara meregenerasi pnpm-lock.yaml menggunakan pnpm 9.15.4 dan mengirimkannya ke branch PR; setelah tersinkron, workflow sementara akan dihapus.

## Verifikasi versi
Jalankan pnpm check:versions dari root. Script membandingkan versi root dengan manifest langsung di packages/*, starter di starters/*, dan template CLI bila tersedia. Target versi: 0.2.0-beta.3.

## Perintah validasi yang harus lulus pada CI

```bash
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

CI menjalankan matriks Node.js 20/22, Linux/Windows, integrasi PostgreSQL, package integrity, coverage, build, E2E, dan release smoke.

## Batas audit
PR ini memperbaiki bug yang diidentifikasi pada source yang diperiksa dan menambah regression tests pada paket yang disentuh. Ini **bukan** bukti bahwa seluruh 239 direktori paket telah diuji menyeluruh, bukan penetration test, dan tidak menjadikan adapter in-memory siap produksi.

OAuth provider flow, persistence API keys, tenant isolation pada database, distributed rate limiting, payment gateway, storage upload, backup target persisten, dan failover multi-region masih memerlukan adapter produksi serta integration tests sebelum dinyatakan siap produksi.

Jangan menyatakan beta.3 sudah terbit di npm hanya karena PR/CI lulus. Publikasi harus dilakukan melalui workflow OIDC dan diverifikasi terhadap registry.
