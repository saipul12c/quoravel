# @quoravel/cache

Caching untuk Quoravel: TTL, pola `remember()`, prefix key, dan store yang dapat diganti.

## Instalasi

```bash
npm install @quoravel/cache@beta
```

## Contoh

```ts
import { createCache, MemoryStore } from '@quoravel/cache';

const cache = createCache(new MemoryStore(), { prefix: 'app', ttlSeconds: 60 });

const posts = await cache.remember('posts:latest', 30, () => repository.latest());

cache.has('posts:latest'); // true
cache.delete('posts:latest');
```

Store kustom cukup mengimplementasikan `CacheStore` (`get`, `set`, `has`, `delete`, `clear`), misalnya adapter Redis atau tabel database.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
