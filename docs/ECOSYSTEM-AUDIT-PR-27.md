# Audit Lanjutan Ekosistem Quoravel — PR #27

## Ringkasan

PR #27 menuntaskan gap audit PR #26, memperbaiki temuan konkret, dan menambahkan regression gates. Tidak ada publikasi npm dalam PR ini. Versi workspace tetap `0.2.0-beta.3`.

## 1. Kompatibilitas modul (ESM dan native require)

- [x] Inventaris 128 paket runtime dan seluruh root/subpath export publik.
- [x] Uji `import()` pada 129 entrypoint: 129 berhasil.
- [x] Klasifikasikan kondisi ekspor: 9 entrypoint memakai `module-sync`; 120 entrypoint ESM-only; tidak ada target kondisi `require` khusus.
- [x] Uji `require()` aktual untuk seluruh 9 entrypoint `module-sync`: 9 berhasil pada Node 22.
- [x] Jalankan audit native `require(esm)` pada Node 20 dan Node 22 di CI. Dukungan native dimulai Node 20.19+/22.12+.
- [x] Putuskan strategi: ESM-first, tanpa artefak CJS terpisah. `module-sync` hanya untuk entrypoint yang mendeklarasikannya; semua entrypoint lain digunakan melalui `import`/dynamic import.
- [x] AreTheTypesWrong menggunakan profil `esm-only`. Resolusi `node10` dan `node16-cjs` di-ignore secara eksplisit dan menghasilkan peringatan `CJSResolvesToESM`; hal ini konsisten dengan kontrak ESM, bukan bukti kompatibilitas CJS lama.
- [x] Dokumentasi README diperjelas agar tidak mengklaim seluruh paket mendukung `require()`.

Perintah lokal: `pnpm build && pnpm check:module-compat`.

## 2. Warning dependency native

- [x] Reverse dependency lockfile memastikan rantai `better-sqlite3@11.10.0 -> prebuild-install@7.1.3`.
- [x] `better-sqlite3` merupakan devDependency pengujian SQLite pada `@quoravel/orm`; bukan dependency runtime dan bukan dependency `argon2`.
- [x] Tidak melakukan upgrade major native driver secara spekulatif. Warning upstream didokumentasikan; kompatibilitas Node 20/22 dan native tests tetap menjadi gate saat upgrade terencana berikutnya.

## 3. Review visual, responsive, dan aksesibilitas starter

- [x] Delapan starter UI diuji pada seluruh route yang tercantum dalam E2E; dua starter API/backend diuji melalui health dan endpoint data.
- [x] E2E mengambil screenshot full-page pada viewport 390px, 768px, dan 1440px untuk Chromium dan Firefox; review screenshot menemukan bahwa route admin-app root, auth-app account, dan SaaS dashboard/teams/billing sempat diuji tanpa login sehingga menampilkan halaman login alih-alih halaman tujuan.
- [x] Keyboard focus dan axe WCAG serious/critical tetap diperiksa.
- [x] Artifact screenshot `starter-visual-review` disimpan di CI untuk review visual dan audit ulang.
- [x] Temuan aktual: tabel pengguna pada `admin-app`, tabel post pada `blog-app`, dan tabel pesanan pada `ecommerce-app` terlalu sempit/berpotensi melebar pada viewport kecil.
- [x] Perbaikan: tabel admin-app (dashboard dan pengguna), blog-app (post), dan ecommerce-app (pesanan) dibungkus region horizontal-scroll berlabel dan dapat difokuskan keyboard. E2E membuat akun khusus untuk auth-app dan memakai akun owner demo untuk SaaS; route terlindungi diverifikasi agar tidak kembali ke login.
- [ ] Konfirmasi ulang E2E seluruh route dan viewport setelah perbaikan tabel dan autentikasi route.

### Temuan tambahan pada paket runtime\n\n- `@quoravel/queue`: jika driver gagal menerima retry manual, daftar failed jobs sebelumnya bisa terhapus; kegagalan menjadwalkan retry otomatis juga bisa membuat job hilang. Kedua jalur kini mempertahankan job pada failed jobs dan menyimpan penyebab retry sebagai `AggregateError`; regression tests memakai driver yang sengaja gagal satu kali.\n- `@quoravel/auth`: `decodeTokenPayload()` sebelumnya mengembalikan JSON apa pun sebagai `TokenPayload`, termasuk array, `sub` bukan string, atau timestamp non-numerik. Sekarang bentuk payload divalidasi sebelum dikembalikan.\n\n## 4. Pendalaman kualitas paket dan integrasi

- [x] Pemeriksaan risiko auth/session/CSRF, ORM/transactions, cache/queue, routing, dan error handling berdasarkan tes implementasi yang ada.
- [x] Temuan batas kedaluwarsa session diperbaiki: kondisi `expiresAt <= now` diterapkan pada memory store, pruning, dan database store.
- [x] Regression tests ditambahkan untuk expiry tepat pada timestamp batas, termasuk integrasi SQLite.
- [x] Changeset patch disiapkan untuk `@quoravel/security` dan generator admin.
- [ ] Audit perilaku mendalam seluruh 128 paket tetap bukan klaim dari coverage agregat; paket berisiko tinggi memiliki tes integrasi khusus dan perlu dipertahankan sebagai quality gate berkelanjutan.

## Baseline PR #26

- Squash merge: `edb385533ac42f9845bae782df37090d885e2131`.
- Run 413: 9/9 job sukses.
- Playwright + axe: 30/30 lulus pada Chromium dan Firefox.
- Vitest: 612 passed, 1 skipped.
- Coverage gate 80% lulus.
- Release smoke menguji 109 project generator; CommonJS runtime test sebelumnya mencakup sembilan entrypoint dari delapan paket runtime.

## Prinsip

- Jangan mengklaim CJS penuh berdasarkan diagnostik yang di-ignore.
- Jangan menghapus tes atau menurunkan quality gates untuk membuat CI hijau.
- Tidak melakukan publikasi npm dari PR ini.
