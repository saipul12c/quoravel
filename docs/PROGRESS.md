# Status Pengembangan & Roadmap Quoravel

**Tanggal pembaruan:** 23 Desember 2026  
**Versi repository:** `0.2.0-beta.3` (disiapkan, belum dipublikasikan)  
**Versi npm terakhir yang terbit:** `0.2.0-beta.2`  
**Versi beta pertama:** `0.1.0-beta.1`  
**Status:** Public beta development — seluruh paket masih beta, belum stable.  
**Repository:** [saipul12c/quoravel](https://github.com/saipul12c/quoravel)

## 1. Ringkasan versi

| Versi | Status | Catatan |
|---|---|---|
| `0.1.0-beta.1` | Riwayat | Beta pertama ekosistem. |
| `0.2.0-beta.1` | Riwayat | Beta sebelumnya, sudah terbit di npm. |
| `0.2.0-beta.2` | Sudah diterbitkan | Seluruh sembilan paket terbit via OIDC; scaffold memiliki known issue instalasi. |
| **`0.2.0-beta.3`** | **Baseline source terbaru** | Perbaikan scaffold, manifest npm, dan hardening keamanan; belum dipublikasikan. |
| `1.0.0` | Target masa depan | Belum dirilis; memerlukan pembekuan API dan penyelesaian acceptance criteria. |

Versi root workspace, seluruh paket `@quoravel/*`, `create-quoravel`, dan `starters/default-app` harus sama. Periksa dengan `pnpm check:versions`.

## 2. Pekerjaan yang telah diperkuat di repository

Untuk target source `0.2.0-beta.3`, PR #21 memperbaiki publikasi manifest npm dan scaffold dari kedua generator, menambahkan release smoke test end-to-end, serta memperketat validasi jalur scaffold dan rantai proxy. Beta.3 belum dipublikasikan; beta.2 tetap versi registry terbaru sampai publikasi beta.3 diverifikasi.



Daftar ini merangkum pekerjaan yang memiliki perubahan source/test/workflow pada PR sebelumnya; ini bukan klaim bahwa semua acceptance criteria produk telah selesai.

- Fondasi monorepo TypeScript, paket modular, kontrak bersama, build, lint, typecheck, dan test.
- CI lintas Node.js 20/22 dan Linux/Windows, integrasi PostgreSQL, E2E Playwright dengan axe, serta coverage gate.
- Hardening service container dan isolasi scope, rekonsiliasi keyed UI, password verify/rehash, dan hardening runtime/security.
- Perbaikan lifecycle CLI/scaffolding dan validasi kontrak bridge.
- Package integrity checks, starter build, dan smoke test scaffold bersih dari tarball lokal.
- Dokumentasi arsitektur, API, quickstart, migrasi, validasi ekosistem, dan prosedur rilis.

## 3. PR #17 — fokus rilis beta dan konsistensi versi

Ruang lingkup PR ini:

1. Merombak total `docs/RELEASE.md` dengan riwayat `0.1.0-beta.1`, baseline terbaru `0.2.0-beta.1`, kebijakan dist-tag, prasyarat kredensial, alur tag, urutan publish, dan verifikasi pasca-publikasi.
2. Menyamakan versi root, seluruh paket publik, dan starter ke `0.2.0-beta.1`.
3. Menambahkan pemeriksaan otomatis agar versi tidak menyimpang.
4. Menambahkan pemeriksaan npm registry setelah publikasi, termasuk metadata/dist-tag dan instalasi bersih paket.
5. Menyelaraskan dokumentasi status beta, upgrade, kompatibilitas, dan prosedur rilis.

PR ini tidak boleh mengklaim bahwa npm publish telah terjadi hanya karena workflow ditambahkan atau CI lulus. Bukti publikasi memerlukan run tag rilis yang benar-benar sukses dan hasil registry.

## 4. Gerbang yang masih memerlukan bukti eksternal/manual

| Area | Status | Bukti yang diperlukan |
|---|---|---|
| Hak publish scope `@quoravel` dan `create-quoravel` | Perlu verifikasi akun | Akses npm, scope ownership, dan 2FA. |
| GitHub Environment dan secret/trusted publisher | Perlu verifikasi pengaturan | Konfigurasi Environment dan autentikasi; nilai secret tidak boleh dicetak. |
| Publikasi versi beta ke npm | Belum boleh diasumsikan | Workflow tag rilis selesai dan seluruh paket terlihat di registry. |
| Instalasi dari npm registry | Perlu uji pasca-publikasi | Instalasi paket dan scaffold dari `@beta` di direktori bersih. |
| Safari/Edge dan keyboard manual | Perlu QA manual | Checklist dengan versi browser, OS, dan hasil aktual. |
| Penetration test / audit OWASP eksternal | Belum dibuktikan | Laporan pengujian independen. |

## 5. Fitur yang tetap berada di roadmap

Fitur berikut tidak boleh didokumentasikan sebagai sudah tersedia hanya karena tercantum di rencana:

- API plugin publik formal.
- Adapter session/rate-limit terdistribusi seperti Redis.
- Streaming SSR.
- Upload multipart.
- Relasi ORM tingkat lanjut dan query cache.
- Dukungan Bun/Deno dan edge runtime.
- HMR penuh.
- Pembekuan kontrak API dan rilis stable `1.0.0`.

Ruang lingkup final dan prioritasnya harus mengikuti PRD serta keputusan arsitektur terbaru.

## 6. Definisi kesiapan rilis

Sebuah beta release baru dapat disebut terverifikasi apabila:

- seluruh manifest versi sinkron;
- CI wajib lulus pada commit/tag yang dirilis;
- semua paket berhasil dipublikasikan;
- dist-tag `beta` menunjuk ke versi yang benar dan `latest` tidak diarahkan ke beta;
- metadata/provenance diperiksa;
- instalasi paket dan scaffold dari npm registry berhasil;
- known issues dan bukti QA dicatat.

Lihat [RELEASE.md](RELEASE.md) untuk langkah operasional dan [ECOSYSTEM-VALIDATION.md](ECOSYSTEM-VALIDATION.md) untuk perintah validasi.

## 7. Catatan interpretasi

- Versi di `package.json` adalah versi source yang disiapkan, bukan bukti ketersediaan di npm.
- Smoke test PR #16 memakai tarball lokal; itu tidak sama dengan instalasi dari registry.
- CI hijau hanya membuktikan job yang benar-benar dijalankan pada commit tersebut.
- Jangan menyebut Quoravel stable sebelum rilis `1.0.0` diumumkan secara eksplisit.
