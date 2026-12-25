# Audit Lanjutan Ekosistem Quoravel — PR #27

## Tujuan

Melanjutkan gap yang sengaja dipisahkan dari PR #26. PR #26 telah di-merge setelah run CI 413 lulus 9/9 job pada commit final.

## 1. Kompatibilitas CommonJS seluruh paket runtime

- [ ] Inventaris seluruh 128 paket implementasi dan root/subpath export publik.
- [ ] Klasifikasikan paket ESM-only dan entrypoint yang secara eksplisit mendukung CommonJS.
- [ ] Putuskan strategi yang konsisten: ESM-first dengan native `require(esm)` pada Node 20.19+/22.12+, atau build CJS terpisah bila dibutuhkan.
- [ ] Perluas consumer runtime test dari 9 entrypoint/8 paket menjadi seluruh entrypoint yang memang dijanjikan kompatibel.
- [ ] Validasi conditional exports, dependency graph, serta top-level await.
- [ ] Tindak lanjuti diagnostik AreTheTypesWrong Node 10/16 yang saat ini di-ignore oleh profil `esm-only`.

**Baseline:** sembilan entrypoint dari delapan paket runtime telah lulus `require()` + `import()` pada Node runner modern. Ini bukan bukti CJS untuk 128 paket dan bukan dual-package build.

## 2. Warning dependency native

- [ ] Telusuri dependency deprecated `prebuild-install@7.1.3` pada dependency tree argon2/native build.
- [ ] Periksa versi upstream, kompatibilitas Node 20/22, opsi migrasi, dan dampak lockfile.
- [ ] Hilangkan warning bila aman; jika tidak, dokumentasikan alasan dan rencana upgrade.

## 3. Review visual dan aksesibilitas starter

- [ ] Tinjau seluruh halaman/route pada 10 starter (termasuk API/backend tanpa UI).
- [ ] Periksa keyboard navigation, visible focus, kontras, hierarchy, dan responsive pada beberapa viewport.
- [ ] Periksa empty/loading/error/success states dan form validation.
- [ ] Catat temuan per starter/route dan perbaiki masalah konkret.
- [ ] Pertahankan Playwright + axe sebagai regression gate, bukan pengganti review manual.

## 4. Pendalaman kualitas paket dan integrasi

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
