# Panduan Rilis Quoravel

Dokumen ini adalah sumber utama prosedur rilis seluruh paket Quoravel. Semua paket publik menggunakan versi lockstep dan seluruh versi saat ini berstatus beta, bukan stable.

## Status versi

| Versi | Status | Keterangan |
|---|---|---|
| `0.1.0-beta.1` | Riwayat | Beta pertama ekosistem Quoravel. |
| `0.2.0-beta.1` | Riwayat | Sudah diterbitkan ke npm. |
| `0.2.0-beta.2` | Sudah diterbitkan | Seluruh sembilan paket terbit melalui Trusted Publishing OIDC; terdapat known issue instalasi scaffold. |
| **`0.2.0-beta.3`** | **Disiapkan di repository** | Perbaikan manifest npm, scaffold, smoke test, dan hardening keamanan. Belum dipublikasikan ke npm. |
| `1.0.0` | Belum dirilis | Target stable setelah API dan acceptance criteria dibekukan. |

> Versi pada manifest repository bukan bukti bahwa versi sudah tersedia di npm. Beta.3 belum boleh disebut terbit sampai workflow tag berhasil dan seluruh versi diverifikasi di registry.

## 1. Paket dan sinkronisasi

Versi harus sama pada root workspace `quoravel`, seluruh paket `@quoravel/*` (128 paket), seluruh paket `create-quoravel*` (111 paket), dan seluruh starter di `starters/*`. Daftar lengkap ada di [`PACKAGES.md`](PACKAGES.md) dan [`PACKAGES-EXTENDED.md`](PACKAGES-EXTENDED.md); daftar paket yang dipublikasikan dan urutannya ada di [`publish-beta.yml`](../.github/workflows/publish-beta.yml).

Starter bukan paket npm terpisah. Sinkronisasi diperiksa oleh `pnpm check:versions`.

## 2. Trusted Publishing OIDC

Setiap paket harus memiliki Trusted Publisher GitHub Actions yang cocok dengan owner `saipul12c`, repository `quoravel`, workflow `publish-beta.yml`, dan environment `npm-publish`. Workflow memerlukan `id-token: write`, Node.js 22.14.0 atau lebih baru, serta npm CLI 11.5.1 atau lebih baru (saat ini dipasang 11.21.0).
- `Allow npm publish` harus aktif pada setiap paket.
- `Allow npm dist-tag` tidak diperlukan selama workflow hanya menjalankan `npm publish --tag beta`, bukan perintah `npm dist-tag` terpisah.
- Jangan menaruh token, OTP, atau kredensial di commit/log.
- Simpan token bootstrap sampai publikasi OIDC end-to-end benar-benar diverifikasi; setelah itu cabut token dan hapus secret lama yang tidak digunakan.

## 3. Pemeriksaan sebelum rilis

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

Release smoke test mem-pack paket, memasang CLI dan generator dari tarball lokal, membuat aplikasi melalui kedua jalur, memasang dependency, membangun aplikasi, menjalankan migrasi, lalu memeriksa health endpoint dan SSR. Tes lokal bukan bukti publikasi atau ketersediaan registry.

Setiap paket internal menjalankan `prepack` melalui `scripts/prepare-package.mjs`. Script mengubah dependency `workspace:` menjadi rentang versi npm yang valid berdasarkan versi root workspace. CLI dan generator juga menyinkronkan template sebelum arsip dibuat. Jangan menghapus hook ini tanpa menguji tarball final.

## 4. Tag dan publikasi beta.3

Sebelum tag: semua manifest dan dokumentasi harus sinkron; `pnpm check:versions`, lint, typecheck, unit/integration tests, E2E, package checks, dan release smoke test wajib lulus; PR harus digabung ke `main`; tag belum boleh ada; dan maintainer harus memberi persetujuan eksplisit untuk publikasi npm.

Setelah semua syarat dipenuhi:

```bash
git tag v0.2.0-beta.3
git push origin v0.2.0-beta.3
```

Tag memicu `.github/workflows/publish-beta.yml`. Jangan mendorong tag saat PR belum digabung atau pemeriksaan belum hijau. Jangan mengulang publikasi dengan nomor versi yang sama jika sebagian paket sudah terbit; npm tidak mengizinkan overwrite versi.

## 5. Urutan publikasi

Urutan lengkap (29 paket `@quoravel/*` + 11 paket `create-quoravel*`) berada di `.github/workflows/publish-beta.yml`. Prinsipnya:

1. `@quoravel/contracts` lebih dulu (leaf).
2. Paket tanpa dependensi internal (`events`, `hooks`, `cache`, `queue`, `realtime`, `authorization`, `validation`, `client`, ...).
3. Paket yang bergantung padanya: `core` → `http` → `router`, `orm`/`security` → `bridge`, `kernel`, dst.
4. `@quoravel/cli`.
5. `create-quoravel`, lalu `create-quoravel-*` lain (semuanya bergantung pada `create-quoravel`).

Semua paket dipublikasikan dengan `npm publish --access public --tag beta`. Jika workflow gagal di tengah urutan, periksa paket yang sudah terbit sebelum mengambil tindakan.

## 6. Verifikasi registry

```bash
# Jalankan untuk setiap paket pada daftar publish-beta.yml, misalnya:
npm view @quoravel/contracts dist-tags version
npm view @quoravel/core dist-tags version
npm view @quoravel/http dist-tags version
npm view @quoravel/ui dist-tags version
npm view @quoravel/bridge dist-tags version
npm view @quoravel/orm dist-tags version
npm view @quoravel/security dist-tags version
npm view @quoravel/cli dist-tags version
npm view create-quoravel dist-tags version
npm view create-quoravel-frontend dist-tags version
```

Pastikan versi tepat, dist-tag `beta` menunjuk ke beta.3, dan `latest` tidak menunjuk ke beta. Periksa metadata provenance. Workflow publikasi juga menginstal scaffold dari registry lalu menjalankan `scripts/registry-smoke.mjs` untuk memastikan health endpoint melaporkan versi scaffold yang tepat dan halaman SSR merespons.

Uji registry dari direktori kosong:

```bash
mkdir quoravel-registry-check && cd quoravel-registry-check
npm init -y
npx create-quoravel@0.2.0-beta.3 registry-smoke-app
cd registry-smoke-app
npm install
npx quora build
npx quora migrate
```

Jalankan aplikasi dan verifikasi health endpoint serta halaman SSR. Catat commit, tag, workflow run, versi Node/npm, OS, dan hasil aktual.

## 7. Dist-tag dan stabilitas

- `beta`: seluruh versi pra-stabil.
- `latest`: hanya versi stable yang diumumkan secara eksplisit.
- Jangan mempromosikan beta ke `latest`.
- API masih dapat berubah selama fase `0.x`; konsumen beta sebaiknya mengunci versi dan membaca changelog sebelum upgrade.

## 8. Kegagalan dan batas klaim

Jika registry verification gagal, periksa status setiap paket. Perbaiki dengan nomor beta berikutnya, bukan overwrite. Pertimbangkan `npm deprecate` untuk versi bermasalah. CI hijau hanya membuktikan job yang benar-benar berjalan; itu tidak menggantikan verifikasi registry, QA browser manual, atau penetration test independen.

## Referensi

- [Workflow publikasi beta](../.github/workflows/publish-beta.yml)
- [npm Trusted Publishers](https://docs.npmjs.com/trusted-publishers/)
- [Validasi ekosistem](ECOSYSTEM-VALIDATION.md)
- [Quickstart](QUICKSTART.md)
- [Changelog](../CHANGELOG.md)
