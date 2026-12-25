# Audit Lanjutan Ekosistem Quoravel — PR #27

## Tujuan

Melanjutkan gap yang sengaja dipisahkan dari PR #26. PR #26 telah di-merge setelah run CI 413 lulus 9/9 job pada commit final.

## 1. Kompatibilitas CommonJS seluruh paket runtime

- [x] Inventaris seluruh 128 paket runtime melalui skrip `scripts/audit-module-compatibility.mjs`; audit dijalankan pada CI setelah build.
- [x] Inventaris kondisi `import`, `module-sync`, dan `require` dilakukan per entrypoint; audit awal menemukan bug pemetaan kondisi `module-sync` yang diperbaiki dalam commit berikutnya.
- [ ] Putuskan strategi yang konsisten. Rekomendasi sementara: ESM-first; tambahkan `module-sync` hanya setelah graph sinkron diverifikasi pada Node 20.19+ dan 22.12+; jangan klaim dukungan CommonJS lama atau buat dual-build massal tanpa kebutuhan pengguna.
- [x] CI menguji `import()` untuk semua entrypoint runtime dan `require()` untuk setiap entrypoint yang menyatakan kondisi `module-sync` atau `require`; ESM-only tidak dipaksa lolos `require()`.
- [ ] Setelah perbaikan pemetaan kondisi `module-sync`, jalankan ulang probe `require()` dan evaluasi top-level await pada seluruh target yang benar-benar mendeklarasikan kondisi tersebut.
- [x] AreTheTypesWrong memang meng-ignore `node10` dan `node16-cjs` pada profil `esm-only`; output memperlihatkan peringatan `CJSResolvesToESM` yang diabaikan. Ini konsisten dengan ESM-only, tetapi berarti kompatibilitas CJS lama tidak didukung. Pertahankan profil ini hanya jika dokumentasi publik secara eksplisit menyebut ESM-only.

**Perintah lokal:** jalankan `pnpm check:module-compat` setelah `pnpm build` untuk mereproduksi audit CI. Runner audit memakai Node 22 agar kondisi `module-sync` benar-benar diuji.\n\n**Hasil audit awal (sebelum koreksi pemetaan `module-sync`):** 128 paket, 129 entrypoint, 129 `import()` sukses, dan 0 entrypoint yang terdeteksi mendukung `require`. Contoh manifest menunjukkan kondisi `module-sync` sudah digunakan oleh beberapa paket; karena itu hasil nol tersebut mengungkap bug audit, bukan kesimpulan produk. Hasil final menunggu CI setelah perbaikan.

## 2. Warning dependency native

- [x] Reverse dependency lockfile menunjukkan `prebuild-install@7.1.3` berasal dari `better-sqlite3@11.10.0`, bukan `argon2`; `better-sqlite3` adalah devDependency `@quoravel/orm` untuk tes SQLite.
- [x] Risiko upgrade major native driver ditinjau: tidak mengganti driver hanya untuk menghilangkan warning transitif karena dapat mengubah ABI/dukungan runtime dan memerlukan validasi native lintas OS.
- [x] Warning dicatat sebagai warning upstream pada dependency pengembangan/test; tidak memengaruhi dependency runtime yang dipublikasikan. Tetap dipantau saat upgrade `better-sqlite3` berikutnya.

## 3. Review visual dan aksesibilitas starter\n\nStatus: E2E menguji seluruh route UI pada viewport 390px, 768px, dan 1440px, memeriksa horizontal overflow, keyboard focus, dan axe serious/critical; screenshot full-page disimpan sebagai artifact CI `starter-visual-review` agar dapat ditinjau. Screenshot adalah bukti inspeksi, bukan klaim bahwa review visual manusia sudah dilakukan. Backend/API diperiksa melalui health dan endpoint data.

- [ ] Tinjau seluruh halaman/route pada 10 starter (termasuk API/backend tanpa UI) secara visual.
- [x] Periksa keyboard focus, axe WCAG serious/critical, dan horizontal overflow pada mobile/tablet/desktop. Review visual manusia untuk hierarchy, spacing, dan konsistensi desain tetap menunggu pemeriksaan artifact.
- [ ] Periksa empty/loading/error/success states dan form validation.
- [ ] Tinjau artifact screenshot per starter/route, catat masalah visual konkret, lalu perbaiki.
- [ ] Pertahankan Playwright + axe sebagai regression gate, bukan pengganti review manual.

### Temuan yang diperbaiki: batas kedaluwarsa session\n\nAudit menemukan perbandingan `expiresAt < now` membuat session masih dianggap valid tepat pada milidetik kedaluwarsa. Memory store, pruning, dan database store sekarang menggunakan batas inklusif (`expiresAt <= now`), dengan regression tests untuk timestamp yang persis sama.\n\n## 4. Pendalaman kualitas paket dan integrasi\n\nStatus: perlu audit risiko lintas paket; coverage agregat bukan bukti coverage merata pada 128 paket.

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
