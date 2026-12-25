# Audit Lanjutan Ekosistem Quoravel — PR #27

## Status dan ruang lingkup

Audit ini melengkapi PR #26 dengan pemeriksaan kompatibilitas modul, dependency native, starter UI, aksesibilitas, dan beberapa jalur runtime berisiko. PR ini tidak melakukan publikasi npm. Versi workspace tetap beta.

## 1. Kompatibilitas ESM dan CommonJS

- [x] Inventaris 128 paket runtime dan seluruh root/subpath export publik.
- [x] Uji import ESM pada 129 entrypoint: 129 berhasil.
- [x] Klasifikasi ekspor: 9 entrypoint mendeklarasikan `module-sync`; 120 entrypoint ESM-only.
- [x] Uji native `require(esm)` pada 9 entrypoint yang mendeklarasikannya.
- [x] Jalankan pemeriksaan kompatibilitas pada Node 20 dan Node 22 di CI.
- [x] Tetapkan strategi ESM-first. Tidak mengklaim bahwa seluruh 128 paket mendukung CommonJS.
- [x] Gunakan profil AreTheTypesWrong `esm-only`; diagnostic untuk resolusi CJS lama tidak dianggap sebagai dukungan CJS.

Perintah audit: `pnpm build && pnpm check:module-compat`.

## 2. Dependency native dan warning deprecated

- [x] Telusuri lockfile: rantai yang memunculkan warning adalah `better-sqlite3@11.10.0 -> prebuild-install@7.1.3`.
- [x] Konfirmasi `better-sqlite3` adalah optional peer dan devDependency pengujian pada paket ORM, bukan dependency runtime umum.
- [x] Tidak melakukan upgrade native driver secara spekulatif. Upgrade harus diuji terhadap native build dan integrasi SQLite pada Node 20/22.

## 3. Starter, visual, dan aksesibilitas

- [x] E2E menguji delapan starter UI melalui route yang terdaftar pada Chromium dan Firefox.
- [x] Screenshot diambil pada viewport mobile 390px, tablet 768px, dan desktop 1440px.
- [x] Pengujian keyboard focus, horizontal overflow, serta axe serious/critical dijalankan.
- [x] Auth-app dan SaaS menggunakan alur autentikasi sebelum menguji route yang dilindungi.
- [x] Tabel admin pada admin-app, blog-app, dan ecommerce-app dibungkus region horizontal-scroll yang berlabel dan dapat difokuskan keyboard.
- [ ] E2E pasca-perbaikan terakhir: CI run 431 masih gagal pada dua browser di route SaaS billing karena elemen select tidak memiliki accessible name. Perbaikan label telah dibuat pada halaman billing; wajib menunggu CI berikutnya sebelum menandai audit visual lulus.
- [x] Dua starter API/backend diuji melalui health dan endpoint yang relevan, bukan screenshot UI.

## 4. Hardening paket runtime

- [x] Queue: kegagalan driver saat retry manual maupun penjadwalan retry otomatis tidak lagi menghilangkan job dari failed list; regression tests mencakup driver yang gagal.
- [x] Auth: payload token divalidasi sebagai object dengan subject nonempty dan timestamp numerik finite.
- [x] Security/session: expiry pada batas waktu diterapkan konsisten pada memory store, pruning, dan database store; regression tests ditambahkan.
- [x] Perubahan runtime terkait dilengkapi changeset patch.

## 5. Batas klaim audit

Coverage agregat bukan bukti bahwa seluruh 128 paket telah diuji secara manual dengan kedalaman identik. Paket berisiko tinggi memiliki regression/integration tests yang ditambahkan atau diperiksa; quality gates harus dipertahankan pada perubahan berikutnya.

## Baseline PR #26

- Squash merge: `edb385533ac42f9845bae782df37090d885e2131`.
- CI run 413: 9/9 job sukses.
- Playwright + axe: 30/30 lulus pada baseline tersebut.
- Vitest: 612 passed, 1 skipped.
- Coverage gate 80% lulus.
- Release smoke menguji 109 project generator.

## Prinsip

- Jangan menyamakan `module-sync` dengan dukungan CJS universal.
- Jangan menurunkan atau menghapus quality gates demi CI hijau.
- Jangan menyatakan pemeriksaan selesai sebelum workflow terbaru lulus.
- Tidak ada publikasi npm dari PR ini.
