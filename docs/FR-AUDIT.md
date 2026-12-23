# Audit Kebutuhan Fungsional FR-01 sampai FR-09

**Tanggal audit:** 23 Desember 2026  
**Repositori:** `saipul12c/quoravel`  
**Baseline:** `main` setelah PR #16 digabung (23 Desember 2026).  
**Metode:** pemeriksaan source code, unit/integration test, starter, dan workflow GitHub Actions. Audit ini bukan penetration test dan bukan QA manual browser.

## Ringkasan

| Requirement | Status audit | Bukti implementasi | Pekerjaan tersisa |
|---|---|---|---|
| FR-01 Container & DI | 🟡 Sebagian besar ada | `Container`: bind/singleton/scoped/instance, auto-resolve, circular dependency, child scope, dispose, dan pencegahan singleton bergantung pada scoped. | Utamakan `static inject`; perluas validasi lintas container dan async factory. |
| FR-02 Routing & Middleware | ✅ Terimplementasi | GET/POST/PUT/PATCH/DELETE/OPTIONS, HEAD tambahan, parameter, nested group, named route, middleware onion async. | Perlu uji beban dan edge-case routing tambahan; bukan blocker dasar beta yang terlihat. |
| FR-03 Reactive UI & Komponen | 🟡 Sebagian besar ada | signal/computed/effect/batch, component setup, lifecycle, Show/For, keyed reconciliation, SSR escaping, hydration. | QA keyboard/manual serta Safari/Edge belum selesai; perlu perluasan pengujian hydration edge-case. |
| FR-04 Full-Stack Bridge | 🟡 Sebagian besar ada | defineAction, manifest hash, schema client/server, error per-field, middleware action. | Skema input/output bersifat opsional; setiap action sensitif harus memasang auth/authorization middleware secara eksplisit. Tambah E2E otorisasi lintas app. |
| FR-05 ORM & Migrasi | ✅ Terimplementasi untuk cakupan beta | Query Builder parameterized, identifier/operator validation, SQLite/PostgreSQL, transaksi, migration up/down dan rollback batch. | Perlu uji kegagalan koneksi, konkurensi migrasi SQLite, dan tipe/dialek edge-case. |
| FR-06 Distribusi Paket | ⏳ Belum terverifikasi end-to-end | Metadata paket, publish workflow beta dan provenance tersedia; gate workflow kini menjalankan quality checks sebelum publish. | Periksa scope npm, hak publish, Environment/secrets, status paket registry, dan fresh install `npx create-quoravel@beta`. |
| FR-07 CLI & DX | 🟡 Implementasi ada, penerimaan parsial | `new/dev/build/migrate/migrate:rollback/version/help`; dev watcher dan build server/client. | Tambah CLI integration test pada direktori sementara dan verifikasi output produksi benar-benar dapat dijalankan. Fresh install registry masih menunggu FR-06. |
| FR-08 Security & Session | 🟡 Sebagian | CSRF, session memory/database, cookie HttpOnly/SameSite, Secure di starter production, rotasi ID, encryption, auth guard, dan helper `verifyAndRehash`. | Integrasikan helper rehash ke penyimpanan password aplikasi; tegaskan kebijakan Argon2id produksi dan uji alur login end-to-end. |
| FR-09 Observability & Operasional | 🟡 Sebagian besar ada | Logger terstruktur, requestId, redaction key, health endpoint, SIGTERM/SIGINT graceful shutdown dengan timeout dan cleanup DB pada starter. | Tambah test timeout/in-flight request; sanitasi request ID masuk dan redaksi secret di teks log perlu diuji (hardening sudah disiapkan di branch audit ini). |

## Temuan historis dan tindak lanjut

Catatan di bawah berasal dari audit terdahulu. Sebagian telah ditangani melalui PR lanjutan (termasuk PR #9–#16); status terkini harus dibaca bersama source dan CI pada `main`. Jangan menganggap seluruh catatan historis masih menjadi bug aktif.

## Temuan yang diperbaiki pada branch audit ini

Perubahan berikut adalah temuan historis pada saat audit ditulis; beberapa kemudian masuk melalui PR terpisah. Periksa riwayat PR dan source `main` sebelum menganggapnya belum diperbaiki:

1. **UI/SSR – atribut event case-insensitive.** Sebelumnya hanya properti `onClick` dengan huruf kapital yang dikenali sebagai event. Atribut seperti `onclick` atau `onerror` huruf kecil dapat lolos sebagai atribut HTML. Renderer sekarang memperlakukan seluruh nama atribut `on...` sebagai event handler dan tidak menserialisasikannya ke HTML SSR. Test DOM dan SSR ditambahkan.
2. **Logger – redaksi teks.** Redaksi sebelumnya fokus pada nama properti context; pesan log dan pesan/stack `Error` dapat memuat pola seperti `APP_KEY=...` atau `token: ...`. Branch audit menambahkan redaksi pola tersebut dan test regresi.
3. **HTTP – request ID masuk.** Header `x-request-id` sebelumnya dipotong 100 karakter tetapi tidak divalidasi, sehingga karakter baris baru dapat masuk ke log. Branch audit hanya menerima karakter aman dengan panjang maksimal 100; input tidak valid diganti ID internal. Test regresi ditambahkan.
4. **Dokumentasi progres.** Status coverage dan bundle CI diselaraskan dengan PR #7/#8 yang sudah masuk `main`.

## Catatan penting untuk keputusan beta

- CI hijau membuktikan job yang ada berhasil, bukan membuktikan seluruh FR sudah memenuhi semua acceptance criteria.
- PR #8 menambahkan coverage, starter build, dan E2E/axe pada workflow publikasi beta. PR tersebut telah digabung setelah seluruh 7 check sukses.
- Starter memasang `argon2` sebagai dependency, tetapi paket `@quoravel/security` mendeklarasikannya sebagai optional peer. Instalasi paket security secara terpisah dapat memakai scrypt fallback jika argon2 tidak dipasang.
- QA keyboard, Safari, dan Edge tetap harus dilakukan manual dan dicatat dengan versi browser/OS.
- Publikasi registry dan instalasi bersih tidak dapat dinyatakan selesai hanya dari source code atau workflow.

## Urutan penyelesaian yang disarankan

1. Merge hardening keamanan dari PR audit setelah CI lulus.
2. Tutup QA manual UI dan browser.
3. Tetapkan kebijakan password produksi: wajib Argon2id atau fallback scrypt diizinkan secara eksplisit; aktifkan rehash otomatis jika memang menjadi acceptance criterion.
4. Tambahkan CLI end-to-end test yang membuat starter di folder sementara, menjalankan build, lalu mengeksekusi artefak server.
5. Verifikasi seluruh paket di npm dan uji `npx create-quoravel@beta` dari lingkungan bersih.
