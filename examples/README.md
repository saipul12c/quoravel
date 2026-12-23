# Quoravel examples

Contoh berikut melengkapi aplikasi penuh di `starters/default-app`.

- [Bootstrap aplikasi dan provider](./application-bootstrap.md)
- [Routing dan middleware](./routing-middleware.md)
- [Database dan migrasi](./database.md)
- [Server Actions dan validasi](./server-actions.md)
- [Autentikasi dan sesi](./authentication.md)
- [Build dan deployment](./production.md)

## Menjalankan starter

```sh
pnpm install
pnpm build
pnpm --filter default-app migrate
pnpm --filter default-app dev
```

Buka `http://localhost:3000`. Kredensial demo hanya untuk lingkungan lokal.
Jangan gunakan akun atau konfigurasi demo di deployment produksi.
