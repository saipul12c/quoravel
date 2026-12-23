# Panduan Rilis Quoravel

Dokumen ini adalah sumber utama prosedur rilis untuk seluruh paket Quoravel. Semua paket publik dirilis bersama dengan versi **lockstep** dan status **beta** sampai proyek secara eksplisit mengumumkan rilis stabil.

## Status versi

| Versi | Status | Keterangan |
|---|---|---|
| `0.1.0-beta.1` | Beta pertama / riwayat | Rilis beta awal ekosistem Quoravel. |
| `0.2.0-beta.1` | Beta sebelumnya | Sudah diterbitkan ke npm. Tetap pre-release, bukan stable. |
| **`0.2.0-beta.2`** | **Versi berikutnya yang sedang disiapkan** | Disiapkan untuk validasi publikasi Trusted Publishing OIDC; belum dipublikasikan. Tidak ada perubahan API/runtime yang diklaim. |
| `1.0.0` | Belum dirilis | Target rilis stabil setelah API dan acceptance criteria dibekukan. |

Versi `0.2.0-beta.1` berarti baseline minor `0.2.0`, dengan nomor beta pertama. Versi ini **tidak** boleh dipromosikan ke npm dist-tag `latest`.

> Versi pada manifest repository menunjukkan versi yang disiapkan oleh source code. Itu bukan bukti bahwa versi tersebut sudah dipublikasikan ke npm. Status registry harus diperiksa secara terpisah.

## 1. Paket dan aturan sinkronisasi

Paket berikut harus memiliki nilai `version` yang identik:

- `@quoravel/contracts`
- `@quoravel/core`
- `@quoravel/http`
- `@quoravel/ui`
- `@quoravel/bridge`
- `@quoravel/orm`
- `@quoravel/security`
- `@quoravel/cli`
- `create-quoravel`

Root workspace `quoravel` dan `starters/default-app` juga mengikuti versi ekosistem. Starter bukan paket npm yang diterbitkan secara terpisah. Sinkronisasi diperiksa oleh `pnpm check:versions` dan menjadi quality gate CI.

Jangan menaikkan satu paket secara terpisah. Semua paket publik menggunakan npm dist-tag `beta`; jangan memindahkan beta ke `latest`.

## 2. Prasyarat publikasi

Sebelum menjalankan rilis, maintainer harus memastikan:

1. Akun/organisasi npm memiliki hak publish untuk scope `@quoravel` dan paket `create-quoravel`.
2. Two-factor authentication dan kebijakan akses npm sesuai persyaratan npm saat publikasi.
3. GitHub Environment `npm-publish` telah dibuat dan memiliki protection/approval rule yang diinginkan.
4. Setiap paket telah dikonfigurasi dengan Trusted Publisher GitHub Actions yang cocok dengan owner `saipul12c`, repository `quoravel`, workflow `publish-beta.yml`, dan environment `npm-publish`.
5. Workflow memakai GitHub OIDC (`id-token: write`), Node.js `22.14.0` atau lebih baru, dan npm CLI `11.5.1` atau lebih baru. Workflow rilis saat ini memasang npm `11.21.0` secara eksplisit.
6. Nama paket, scope, versi, dan dist-tag telah diverifikasi terhadap npm registry.
7. Tidak ada token, OTP, atau kredensial yang ditulis ke commit, log, dokumentasi, atau output build.

Publikasi menggunakan Trusted Publishing OIDC sehingga tidak memerlukan secret publish `NPM_TOKEN`. Jangan menghapus token bootstrap lama sebelum publikasi OIDC pertama berhasil diverifikasi; setelah OIDC terbukti berhasil, cabut token bootstrap yang sudah tidak diperlukan.

## 3. Pemeriksaan sebelum rilis

Gunakan Node.js 20 atau 22 dan pnpm sesuai versi workspace.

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

Gerbang tersebut memeriksa kualitas kode, coverage minimum yang dikonfigurasi CI, hasil build, metadata/deklarasi paket, isi tarball, starter, E2E, dan instalasi scaffold menggunakan tarball lokal.

**Penting:** `test:release-smoke` menggunakan paket lokal hasil `npm pack`. Tes itu tidak mengakses npm registry, tidak membuktikan hak publikasi, dan tidak membuktikan bahwa `create-quoravel@beta` tersedia untuk publik.

## 4. Menyiapkan versi dan tag

1. Pastikan semua manifest menggunakan versi beta lockstep yang sama.
2. Periksa output `pnpm check:versions`.
3. Perbarui root dan package changelog serta catatan perubahan.
4. Pastikan branch `main` bersih dan seluruh CI lulus.
5. Buat tag yang sesuai dengan versi manifest. Untuk lini saat ini, pola tag adalah `v0.2.0-beta.N`, misalnya:

```bash
git tag v0.2.0-beta.2
git push origin v0.2.0-beta.2
```

Untuk `0.2.0-beta.2`, jangan jalankan perintah di atas sampai PR persiapan versi digabung dan maintainer memberikan persetujuan eksplisit untuk publikasi OIDC.

Jangan membuat atau mendorong tag sebelum versi, isi paket, izin publikasi, dan hasil CI diperiksa. Workflow `.github/workflows/publish-beta.yml` dipicu oleh tag `v0.2.0-beta.*`.

## 5. Urutan publikasi

Workflow menerbitkan paket sesuai urutan dependensi:

1. `@quoravel/contracts`
2. `@quoravel/core` dan `@quoravel/ui`
3. `@quoravel/http`
4. `@quoravel/orm` dan `@quoravel/security`
5. `@quoravel/bridge`
6. `@quoravel/cli`
7. `create-quoravel`

Publikasi memakai `npm publish --access public --tag beta` melalui Trusted Publishing OIDC. npm secara otomatis membuat provenance untuk publikasi GitHub Actions yang memenuhi syarat; flag `--provenance` tidak diperlukan. Izin `Allow npm publish` harus aktif pada setiap Trusted Publisher. Izin `Allow npm dist-tag` hanya diperlukan bila workflow menjalankan perintah terpisah seperti `npm dist-tag add` atau `npm dist-tag rm`; keduanya merupakan izin independen. Jika publikasi berhenti di tengah urutan, periksa paket yang sudah terbit sebelum mengulang workflow. Jangan menganggap seluruh ekosistem terbit hanya karena sebagian paket berhasil.

## 6. Verifikasi npm registry setelah publikasi

Workflow harus memverifikasi registry setelah proses publish, bukan hanya mengandalkan keberhasilan perintah `npm publish`.

Pemeriksaan manual:

```bash
npm view @quoravel/contracts dist-tags version
npm view @quoravel/core dist-tags version
npm view @quoravel/http dist-tags version
npm view @quoravel/ui dist-tags version
npm view @quoravel/bridge dist-tags version
npm view @quoravel/orm dist-tags version
npm view @quoravel/security dist-tags version
npm view @quoravel/cli dist-tags version
npm view create-quoravel dist-tags version
```

Untuk setiap paket, pastikan:

- versi yang ditampilkan sama dengan versi manifest dan tag yang sedang dirilis;
- dist-tag `beta` menunjuk ke versi beta yang baru;
- dist-tag `latest` tidak berubah menjadi versi beta;
- metadata registry dan provenance tersedia sesuai konfigurasi rilis.

Kemudian lakukan instalasi di direktori sementara yang bersih:

```bash
mkdir quoravel-registry-check
cd quoravel-registry-check
npm init -y
npm install @quoravel/contracts@beta @quoravel/core@beta \
  @quoravel/http@beta @quoravel/ui@beta @quoravel/bridge@beta \
  @quoravel/orm@beta @quoravel/security@beta @quoravel/cli@beta \
  create-quoravel@beta
```

Uji scaffold dari registry secara terpisah:

```bash
npx create-quoravel@beta registry-smoke-app
cd registry-smoke-app
npm install
npx quora build
npx quora migrate
```

Jalankan aplikasi hasil scaffold dan verifikasi health endpoint serta halaman SSR sesuai prosedur E2E/release smoke. Catat commit, tag, run Actions, versi npm, OS, Node.js, dan hasil pengujian. Jangan menandai checklist sebagai selesai tanpa bukti run yang aktual.

## 7. Dist-tag dan kebijakan stabilitas

- `beta`: seluruh versi pra-stabil, termasuk `0.1.0-beta.1` dan `0.2.0-beta.1`.
- `latest`: hanya untuk versi stabil yang memang telah diumumkan sebagai stable.
- Jangan menggunakan `latest` untuk versi beta.
- API masih dapat berubah selama fase `0.x`; pengguna beta sebaiknya mengunci versi aplikasi dan membaca changelog sebelum upgrade.

## 8. Penanganan kegagalan rilis

- Jika verifikasi registry gagal, periksa status tiap paket; npm tidak menyediakan overwrite versi yang sudah diterbitkan.
- Perbaiki masalah dengan versi beta berikutnya, bukan menerbitkan ulang nomor versi yang sama.
- Jika versi yang terbit bermasalah, pertimbangkan `npm deprecate` dengan pesan yang jelas dan arahkan pengguna ke versi beta yang benar.
- Jangan menghapus atau mengubah dist-tag tanpa memahami dampaknya pada instalasi pengguna.
- Jangan mengklaim rilis berhasil sebelum semua paket dan instalasi scaffold diverifikasi.

## 9. Bukti rilis dan batas klaim

Setiap rilis harus memiliki tautan tag, commit, workflow run, daftar versi registry, hasil instalasi bersih, dan catatan known issues. CI hijau hanya membuktikan job yang benar-benar dijalankan pada commit tersebut. CI lokal/tarball tidak menggantikan verifikasi npm registry, QA manual browser, atau uji produksi.

## Referensi

- [Workflow publikasi beta](../.github/workflows/publish-beta.yml)
- [Dokumentasi npm Trusted Publishing](https://docs.npmjs.com/trusted-publishers/)
- [Panduan validasi ekosistem](ECOSYSTEM-VALIDATION.md)
- [Quickstart](QUICKSTART.md)
- [Changelog](../CHANGELOG.md)
