# Audit Lanjutan Ekosistem Quoravel — PR #27

## Tujuan

Melanjutkan gap yang sengaja dipisahkan dari PR #26. PR #26 telah di-merge setelah run CI 413 lulus 9/9 job pada commit final.

## 1. Kompatibilitas CommonJS seluruh paket runtime

- [x] Inventaris seluruh 128 paket runtime melalui skrip `scripts/audit-module-compatibility.mjs`; audit dijalankan pada CI setelah build.
- [x] Klasifikasi ESM-only, `module-sync` (native `require(esm)`), dan target `require` eksplisit dilakukan per entrypoint.
- [ ] Putuskan strategi yang konsisten: ESM-first dengan native `require(esm)` pada Node 20.19+/22.12+, atau build CJS terpisah bila dibutuhkan.
- [x] CI menguji `import()` untuk semua entrypoint runtime dan `require()` untuk setiap entrypoint yang menyatakan kondisi `module-sync` atau `require`; ESM-only tidak dipaksa lolos `require()`.
- [x] Validasi target ekspor, resolusi `require()` aktual, dan graph ESM sinkron (top-level await yang membuat `require(esm)` asinkron akan gagal pada probe Node 22).
- [ ] Tindak lanjuti diagnostik AreTheTypesWrong Node 10/16 yang saat ini di-ignore oleh profil `esm-only`.

**Perintah lokal:** jalankan `pnpm check:module-compat` setelah `pnpm build` untuk mereproduksi audit CI. Runner audit memakai Node 22 agar kondisi `module-sync` benar-benar diuji.\n\n**Baseline:** sembilan entrypoint dari delapan paket runtime telah lulus `require()` + `import()` pada Node runner modern. Ini bukan bukti CJS untuk 128 paket dan bukan dual-package build.

## 2. Warning dependency native

- [x] Reverse dependency lockfile menunjukkan `prebuild-install@7.1.3` berasal dari `better-sqlite3@11.10.0`, bukan `argon2`; `better-sqlite3` adalah devDependency `@quoravel/orm` untuk tes SQLite.
- [x] Risiko upgrade major native driver ditinjau: tidak mengganti driver hanya untuk menghilangkan warning transitif karena dapat mengubah ABI/dukungan runtime dan memerlukan validasi native lintas OS.
- [x] Warning dicatat sebagai warning upstream pada dependency pengembangan/test; tidak memengaruhi dependency runtime yang dipublikasikan. Tetap dipantau saat upgrade `better-sqlite3` berikutnya.

## 3. Review visual dan aksesibilitas starter\n\nStatus: pemeriksaan otomatis E2E + axe dari PR #26 tetap aktif. Audit visual manual lintas 10 starter tidak boleh ditandai selesai tanpa inspeksi screenshot setiap route/viewport; bagian ini tetap menjadi pekerjaan yang belum tervalidasi secara visual.

- [ ] Tinjau seluruh halaman/route pada 10 starter (termasuk API/backend tanpa UI) secara visual.
- [ ] Periksa keyboard navigation, visible focus, kontras, hierarchy, dan responsive pada beberapa viewport.
- [ ] Periksa empty/loading/error/success states dan form validation.
- [ ] Catat temuan per starter/route dan perbaiki masalah konkret.
- [ ] Pertahankan Playwright + axe sebagai regression gate, bukan pengganti review manual.

## 4. Pendalaman kualitas paket dan integrasi\n\nStatus: perlu audit per paket lebih lanjut; coverage agregat bukan bukti coverage merata pada 128 paket.

- [ ] Prioritaskan API publik dan edge cases berdasarkan risiko, bukan sekadar menambah tes dangkal.
- [ ] Periksa integrasi auth/session/CSRF, ORM/transactions, cache/queue, security, routing, dan error handling lintas paket.
- [ ] Tinjau coverage rendah per paket dan tambahkan tes perilaku yang bermakna.

## Baseline PR #26

- Squash merge: `edb385533ac42f9845bae782df37090d885e2131`.
- Run 413: 9/9 job sukses.
- Playwright + axe: 30/30 lulus pada Chromium dan Firefox.
- Vitest: 612 passed, 1 skipped.
- Coverage gate 80% lulus.
- Release smoke menguji 109 project generator; CommonJS runtime test mencakup sembilan entrypoint dari delapan paket runtime.
- Versi workspace: `0.2.0-beta.3`.

## Prinsip

- PR #27 tetap Draft sampai strategi CommonJS dan hasil audit prioritas divalidasi.
- Jangan mengklaim CJS penuh berdasarkan diagnostik yang di-ignore.
- Jangan menghapus tes atau menurunkan quality gates untuk membuat CI hijau.
- Tidak melakukan publikasi npm dari PR ini.
