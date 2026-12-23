# Final Architecture & Integration Audit — Beta 3

Tanggal pemeriksaan: 2026-12-23  
Branch: `fix/beta-3-audit-hardening`  
Pull request: #25

## Ringkasan

Quoravel sudah memiliki fondasi framework full-stack yang nyata: application/container lifecycle, HTTP kernel/router, ORM dengan SQLite/PostgreSQL, session/security middleware, SSR/reactive UI, typed RPC bridge, CLI, dan starter default yang dapat dibangun serta dijalankan melalui release smoke test.

Namun, **jumlah direktori paket bukan ukuran jumlah fitur produksi yang selesai**. Inventaris branch ini menunjukkan 239 direktori di `packages/`:
- 128 paket implementasi/library utama.
- 111 paket pembuat/preset: `create-quoravel` dan 110 paket `create-quoravel-*` selain generator utama `create-quoravel`.
- 10 starter app yang benar-benar tersedia di `starters/`.

Audit ini adalah inventaris dan pemeriksaan arsitektur lintas area dengan penelusuran kode pada paket inti, keamanan, database, AI, integrasi, distribusi, serta starter. Ini **bukan** klaim bahwa setiap baris dari 128 paket telah ditinjau manual satu per satu.

## Inventaris dan bukti pengujian

- Tree repository memuat 325 file source JS/TS non-test di bawah `packages/`, termasuk 128 entry `src/index.ts`.
- Ada 63 file test di dalam direktori source paket.
- Tes paket lokal ditemukan pada 32 dari 128 paket implementasi/library utama. Artinya, 96 paket utama belum memiliki file test lokal pada struktur `src/` yang diperiksa.
- CI menetapkan coverage agregat minimum 75%. Angka agregat ini tidak membuktikan setiap paket memiliki coverage memadai.
- Workspace memiliki 10 starter: `default-app`, `admin-app`, `api-app`, `auth-app`, `backend-app`, `blog-app`, `ecommerce-app`, `frontend-app`, `saas-app`, dan `telwincss-app`.
- Build workspace menjalankan skrip build semua workspace package/starter. Namun, release smoke test dan E2E browser saat ini berpusat pada `default-app`; starter lain belum memperoleh validasi runtime end-to-end yang setara.

Paket yang memiliki tes source saat audit: `ai-tools`, `api-keys`, `authorization`, `backup`, `bridge`, `cache`, `circuit-breaker`, `cli`, `contracts`, `core`, `database-pool`, `downloads`, `events`, `filesystem`, `hooks`, `http`, `mfa`, `oauth`, `oidc`, `orm`, `passkeys`, `payments`, `queue`, `rate-limit`, `realtime`, `resilience`, `security`, `session`, `tenancy`, `ui`, `uploads`, dan `validation`.

## Temuan utama

### P1 — Banyak nama `create-quoravel-*` adalah preset metadata, bukan aplikasi domain khusus

Sebagian besar paket pembuat menggunakan satu template dasar `default-app` melalui `create-quoravel/scaffold`. Contoh yang diperiksa:
- `create-quoravel-ai-agent` menambahkan metadata preset (AI agent, tools, memory) ke `quoravel.preset.json`.
- `create-quoravel-agriculture` menambahkan metadata pertanian ke file preset.
- Keduanya tidak menambahkan model, migration, route, service, atau workflow domain AI/pertanian ke aplikasi hasil scaffold.

Dengan demikian, nama dan deskripsi sebagian preset memberi kesan fitur domain sudah dibuat, padahal implementasinya masih starter generik + metadata. Ini perlu dibenahi sebelum keluarga preset dipromosikan sebagai generator aplikasi domain siap pakai.

### P1 — Validasi starter belum merata

- `default-app` diuji melalui build, release smoke (pack → install → scaffold → build → migrate → HTTP health/login/SSR), serta E2E dan accessibility checks.
- Sembilan starter lain ikut workspace build, tetapi belum memiliki release smoke dan E2E yang setara untuk alur autentikasi, database, route, asset, dan fitur domain masing-masing.
- Sebagian besar dari 110 paket pembuat belum diuji satu per satu melalui instalasi tarball dan scaffold hasil akhirnya.

### P2 — Cakupan test per paket belum seimbang

32/128 paket utama memiliki test lokal di source. Paket sederhana memang tidak selalu membutuhkan banyak test, tetapi paket keamanan, stateful, concurrency, database, dan integrasi seharusnya memiliki tes kontrak, boundary, dan failure-path masing-masing. Coverage agregat tidak cukup sebagai satu-satunya gerbang kualitas.

### P2 — Sejumlah paket adalah primitives/adapters, bukan layanan lengkap

Nama paket perlu dibaca sesuai batas implementasi aktual:
- `ai-core`, `ai-tools`, `ai-models`, `ai-workflows`, dan `embeddings` menyediakan kontrak/registry/orchestration primitives. Tidak ada vendor AI provider bawaan pada `ai-core`; aplikasi harus memasok provider.
- `oauth` menyediakan helper URL/callback/PKCE/token normalization; bukan implementasi lengkap authorization server/client dengan seluruh network/token lifecycle.
- `oidc` mem-parsing discovery dan memvalidasi claims; signature/JWKS verification secara eksplisit berada di lapisan JWT lain.
- `passkeys` membangun WebAuthn options dan menyimpan credential/counter; bukan verifikasi attestation/assertion cryptographic lengkap.
- `sso` menyediakan registry/routing/session primitives; bukan implementasi protokol SAML/OIDC lengkap.
- `queue` bawaan adalah in-memory. Driver interface dapat diperluas, tetapi durability, worker lintas proses, locking, recovery, dan ack broker tidak disediakan oleh memory driver.
- `realtime` adalah in-process hub dan socket adapter contract, bukan server WebSocket terdistribusi dengan autentikasi/presence lintas node.
- `uploads` memeriksa metadata MIME/ekstensi/ukuran dan membangun FormData; tidak menyediakan storage, file signature inspection, malware scanning, atau content sanitization.
- `database-replication`, `multiregion`, dan `load-balancer` menyediakan pemilihan/registry/status/endpoint primitives; bukan transport replikasi, consensus/quorum database, atau failover koneksi otomatis.
- `cache`, `session`, `sso`, dan beberapa registry lain menggunakan state in-memory kecuali aplikasi memasok store/persistence adapter.
- `payments` memory provider hanya fake untuk development/testing, bukan gateway pembayaran.

Ini bukan otomatis bug jika kontrak dan README menyebut batasnya dengan jelas. Namun, klaim fitur harus konsisten agar pengguna tidak mengira paket primitives tersebut sudah menjadi sistem produksi penuh.

### P2 — Integrasi database starter dan CLI

Ditemukan perbedaan konfigurasi PostgreSQL: server memakai `config/database.ts`, sedangkan `quoravel.config.ts` sebelumnya memberi URL kosong jika `DB_URL` tidak tersedia. Akibatnya perintah migrasi CLI dapat memakai konfigurasi berbeda dari server. Perbaikan di PR #25 menyamakan validasi: PostgreSQL wajib memiliki `DB_URL`, dan dokumentasi kini menyebut instalasi peer driver `pg`.

### P2 — Salinan template CLI dapat tertinggal dari starter sumber

`packages/cli/template` adalah salinan yang disinkronkan saat `prepack`, sedangkan sumber kanonis ada di `starters/default-app`. Sebelum perbaikan, CLI yang dijalankan langsung dari monorepo memilih salinan template terlebih dahulu; salinan itu bisa tertinggal sampai proses `prepack`. Perbaikan di PR #25 membuat CLI monorepo memprioritaskan starter kanonis dan hanya memakai template paket sebagai fallback untuk instalasi terbitan.

### P2 — Retry manual pada queue tidak menjalankan siklus retry baru

Sebelumnya `retryFailed()` mengantre ulang job dengan `attempts` yang sudah mencapai `maxAttempts`. Ketika diproses kembali, job langsung gagal lagi tanpa mendapat kesempatan percobaan baru. Perbaikan di PR #25 mengatur ulang counter saat retry manual dan menambahkan regression tests.

## Perbaikan yang masuk PR #25

Selain tiga temuan di atas, PR ini juga menangani temuan audit sebelumnya:
- Isolasi record API key dari mutasi pemanggil.
- Mencegah `extraParams` OAuth menimpa parameter protokol yang dicadangkan.
- Reservasi kapasitas saat membuat koneksi pool secara concurrent.
- Cache manager hanya membersihkan key miliknya.
- Normalisasi domain tenancy.
- Menghapus fallback session ID berbasis `Math.random`.
- Membatasi concurrent half-open probes pada circuit breaker/resilience.
- Validasi parameter TOTP dan kekuatan secret.
- Memastikan lifecycle capture/refund payment memory provider konsisten.
- Menyamakan konfigurasi PostgreSQL CLI/server.
- Memastikan CLI lokal memakai starter kanonis.
- Memperbaiki retry manual queue.

## Penilaian starter default

`default-app` sudah mengintegrasikan paket inti yang memang diperlukan oleh starter: contracts, core, HTTP, ORM, security, UI, bridge, dan CLI. Alur SSR + hydration island, login/session, CSRF, rate limit login, route authorization, Server Action RPC, migrasi, static assets, graceful shutdown, dan database sudah punya implementasi yang dapat ditelusuri. CI release smoke dan E2E memvalidasi jalur utama tersebut.

Starter ini **tidak dimaksudkan mengintegrasikan semua 128 paket secara otomatis**. Paket tambahan harus dipasang dan dikonfigurasi sesuai kebutuhan aplikasi. Integrasi lintas paket yang belum diuji tidak boleh dianggap otomatis kompatibel hanya karena semua paket dapat dibangun.

## Rekomendasi sebelum menyebut ekosistem siap rilis

1. Audit per keluarga paket dengan prioritas keamanan/auth, database/ORM, queue/events/realtime, storage/uploads, AI/integrations, dan billing/payments.
2. Tambahkan contract tests dan failure-path tests per paket stateful/concurrent/security-critical.
3. Jalankan scaffold + build + migrate + HTTP smoke untuk seluruh 10 starter.
4. Jalankan install-tarball + scaffold smoke untuk semua 110 paket `create-quoravel-*`, atau kurangi jumlah preset sampai tiap preset benar-benar punya implementasi unik.
5. Ubah README preset yang masih mengklaim fitur domain tetapi hanya menghasilkan metadata.
6. Tetapkan status kapabilitas yang eksplisit pada dokumentasi: `primitive`, `adapter contract`, `in-memory`, `integrated`, atau `production-ready`.

**Kesimpulan:** Quoravel sudah memiliki framework core dan starter default yang nyata serta berhasil melewati pipeline CI pada commit sebelumnya. Namun, seluruh ekosistem 128 paket belum dapat dinyatakan matang/teruji merata, dan keluarga 110 generator preset belum sesuai ekspektasi bila dipahami sebagai 110 aplikasi domain yang sudah terimplementasi. Semua paket masih beta; status produksi harus diberikan per kapabilitas, bukan berdasarkan jumlah paket atau keberhasilan build.


## Audit lanjutan setelah pemeriksaan awal

Pemeriksaan lanjutan pada keluarga queue, realtime, AI tools, dan events menemukan beberapa celah implementasi tambahan. Perbaikan berikut ditambahkan ke PR #25 beserta regression tests:

- **Queue:** opsi `retryDelayMs`, `delayMs`, `maxAttempts`, dan `process(limit)` sekarang divalidasi. Nilai negatif, bukan finite, atau bukan bilangan bulat sesuai kontrak ditolak sebelum job masuk antrean. Clock juga harus berupa fungsi dan menghasilkan waktu finite.
- **Realtime:** pesan WebSocket yang diterima dari socket tidak lagi di-echo kembali ke socket pengirim, tetapi tetap diteruskan ke subscriber lain. Decoder bawaan memeriksa bahwa event berupa string non-kosong dan payload tersedia.
- **AI Tools:** definisi tool divalidasi ketika registrasi, termasuk nama, deskripsi, handler, tipe parameter, dan required flag. Eksekusi memeriksa tipe nilai argumen (termasuk menolak angka non-finite), serta snapshot definisi disimpan agar mutasi objek dari luar tidak mengubah kontrak tool terdaftar.
- **Events:** pencocokan wildcard rekursif `**` diperbaiki agar tidak mengabaikan segmen pola yang berada setelahnya. Nama event/pola, listener, priority, dan opsi `once` juga divalidasi.

Catatan: perbaikan ini memperkuat primitive yang tersedia, tetapi tidak mengubah batas arsitektur paket. Queue tetap in-memory tanpa durability lintas proses; realtime tetap hub in-process tanpa broadcast lintas node; AI Tools tetap memerlukan aplikasi untuk memasok tool handler dan provider AI.


## Audit lanjutan: database, ORM, cache, dan session

Pemeriksaan implementasi lebih dalam menemukan dan memperbaiki beberapa masalah tambahan:

- **ORM PostgreSQL — nested transaction:** transaksi luar sudah membuka `BEGIN`, tetapi driver transaksi yang diberikan ke callback memulai depth dari nol. Nested `Connection.transaction()` kemudian dapat mengirim `BEGIN` kedua pada client PostgreSQL yang sama, padahal seharusnya memakai savepoint. Driver transaksi sekarang dimulai pada depth satu; nested transaction memakai `SAVEPOINT`. Regression tests memeriksa urutan SQL dan rollback nested.
- **Cache — TTL/configuration:** store sebelumnya menerima TTL negatif atau non-finite, sehingga konfigurasi keliru dapat membuat cache langsung kedaluwarsa tanpa pesan yang jelas. TTL, clock, prefix, dan key sekarang divalidasi. Tes mencakup batas expiry dan konfigurasi tidak valid.
- **Session — isolasi data bersarang:** salinan store sebelumnya hanya dangkal, sehingga array/objek di dalam data session dapat tetap berbagi referensi antara pemanggil dan store. Clone sekarang rekursif untuk array/objek biasa dan Date, termasuk referensi siklik. TTL, clock, serta ID generator juga divalidasi. Regression tests memeriksa isolasi di kedua arah.

Batasan yang tetap berlaku:
- Cache dan MemorySessionStore tetap in-memory; tidak menyediakan persistence/distribusi antar proses.
- Clone session ditujukan untuk struktur data biasa (plain objects, arrays, Date); aplikasi sebaiknya menyimpan data sesi yang serializable.
- PostgreSQL transaction tetap bergantung pada satu dedicated pooled client selama transaksi.

## Audit lanjutan: filesystem in-memory

Pemeriksaan `MemoryFilesystem.list()` menemukan bahwa implementasi sebelumnya hanya mengembalikan file yang parent-nya tepat sama dengan direktori yang diminta. Subdirektori tidak pernah muncul, meskipun `FileStat` sudah menyediakan properti `isDirectory`. Akibatnya, pemanggil tidak dapat menelusuri struktur direktori secara bertahap.

Perbaikan di PR #25 membuat `list()` mengembalikan file langsung dan direktori anak langsung, termasuk untuk root dan direktori bertingkat. Entri direktori disintesis dari jalur file yang tersimpan, diberi `isDirectory: true`, dan timestamp-nya mengikuti perubahan terbaru di bawah direktori tersebut. Regression tests ditambahkan untuk normalisasi path, traversal yang dibatasi ke root virtual, listing direktori bertingkat, direktori yang tidak ada, serta operasi copy/stat/delete.

Batasan: paket ini tetap merupakan adapter in-memory; ia bukan adapter filesystem OS dan tidak menyediakan persistence ke disk.

## Audit lanjutan: uploads dan downloads

Paket `uploads` dan `downloads` sebelumnya menyediakan utilitas dasar yang berguna, tetapi validasi input belum cukup defensif untuk dipakai sebagai lapisan keamanan aplikasi.

Perbaikan `uploads`:
- Memvalidasi objek file, ukuran, tipe metadata, dan nama file sebelum diproses.
- Menolak nama file yang mengandung separator path atau karakter kontrol, serta nama field FormData yang kosong atau mengandung karakter kontrol.
- Memvalidasi bentuk array aturan MIME/ekstensi dan membandingkan MIME type serta ekstensi secara case-insensitive.
- Regression tests mencakup input malformed, ukuran, MIME, ekstensi, field FormData, dan koleksi file.

Perbaikan `downloads`:
- Menolak filename berupa path, nama kosong, dan karakter kontrol agar tidak dapat menyuntikkan header.
- Membuat fallback ASCII dan parameter UTF-8 pada `Content-Disposition` secara konsisten.
- Memvalidasi MIME type, disposition, key registry, dan tipe payload.
- Menyamakan MIME type Blob dengan MIME type descriptor, serta menguji salinan byte input dan header hasil deskripsi.

Batasan: `uploads` tetap melakukan validasi metadata, bukan pemeriksaan magic bytes/signature, malware scanning, sanitasi isi, atau penyimpanan. `downloads` menghasilkan Blob dan header deskriptif; ia bukan adapter HTTP yang otomatis mengirim response atau mengelola streaming.

## Audit lanjutan: konsistensi filesystem in-memory

Selain perbaikan listing direktori, `MemoryFilesystem` kini menolak konflik antara file dan direktori (misalnya file `a` bersamaan dengan path `a/b.txt`). `exists()` dan `stat()` juga mengenali direktori implisit yang terbentuk dari file di bawahnya. Regression tests ditambahkan untuk konflik write/append dan metadata direktori.

Batasan tetap: adapter ini menyimpan data hanya di memori. Ia bukan implementasi disk filesystem dan tidak mempertahankan data setelah proses berakhir.
