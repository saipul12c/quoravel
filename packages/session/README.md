# @quoravel/session

Manajemen sesi yang tidak terikat framework untuk Quoravel: data sesi, **flash message**, sliding expiry, dan regenerasi id. Penyimpanan bersifat pluggable melalui `SessionStore`; paket ini menyertakan store in-memory.

## Instalasi

```bash
npm install @quoravel/session@beta
```

## Contoh

```ts
import { MemorySessionStore, SessionManager } from '@quoravel/session';

const manager = new SessionManager(new MemorySessionStore(), { ttl: 60 * 60 * 1000 });

const session = await manager.create({ userId: 42 });
await manager.flash(session, 'status', 'Berhasil disimpan');

const loaded = await manager.load(session.id);
const messages = loaded ? await manager.takeFlash(loaded, 'status') : [];

if (loaded) {
  const renewed = await manager.regenerate(loaded);
  await manager.destroy(renewed.id);
}
```

- `MemorySessionStore` menyimpan salinan sesi sehingga data tersimpan tidak bisa diubah dari luar.
- `load` memperpanjang masa berlaku (sliding expiry) dan menghapus sesi kedaluwarsa.
- `regenerate` mengganti id tanpa kehilangan data, cocok dipanggil setelah login.
- Implementasikan `SessionStore` (Redis, database, edge KV) untuk penyimpanan produksi.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
