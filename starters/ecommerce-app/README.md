# ecommerce-app (Starter Quoravel)

Toko online full-stack: katalog produk, halaman produk, keranjang berbasis sesi, checkout, riwayat pesanan pembeli, dan halaman pesanan untuk admin.

## Provisioning production

Sebelum migrasi pertama di production, atur `BOOTSTRAP_ADMIN_EMAIL` dan `BOOTSTRAP_ADMIN_PASSWORD` (minimal 12 karakter); `BOOTSTRAP_ADMIN_NAME` opsional. Migrasi akan gagal dengan pesan konfigurasi yang jelas jika email/password tidak valid. Password disimpan dalam bentuk hash. Seed akun demo hanya dibuat di development/test.

## Menjalankan (di dalam monorepo)

```bash
pnpm install
pnpm build
pnpm --filter ecommerce-app migrate
pnpm --filter ecommerce-app dev
```

Buka http://localhost:3000. Akun demo (development):

| Email | Password | Peran |
| :--- | :--- | :--- |
| `admin@quoravel.dev` | `password` | admin |
| `buyer@quoravel.dev` | `password` | pembeli |

## Alur

| Rute | Keterangan |
| :--- | :--- |
| `GET /` | Katalog produk. |
| `GET /products/:id` | Detail + tambah ke keranjang. |
| `POST /cart` | Tambah item (stok dibatasi). |
| `GET /cart` | Keranjang + total. |
| `POST /cart/:id/remove` | Hapus item. |
| `POST /checkout` | Membuat order + `order_items`, mengurangi stok (perlu login). |
| `GET /orders` | Riwayat pesanan pembeli. |
| `GET /admin/orders` | Semua pesanan + pendapatan (admin). |
| `GET/POST /login`, `POST /logout` | Autentikasi. |

Keranjang disimpan di sesi; checkout memindahkannya ke tabel `orders`/`order_items` dan mengosongkan keranjang. Order baru berstatus `pending`, bukan `paid`: starter ini belum mengintegrasikan gateway atau konfirmasi pembayaran. Angka di halaman admin adalah nilai total order, bukan pendapatan yang sudah diterima.

## Struktur

```text
app/Support/app.ts   # CSRF, hasher, auth, middleware admin, keranjang, renderer
config/index.ts
database/migrations/ # users, sessions, products, orders, order_items + seed
resources/ui/        # Layout + halaman toko/produk/keranjang/login/pesanan/admin
routes/web.ts
server.ts
```
