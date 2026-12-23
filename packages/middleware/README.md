# @quoravel/middleware

Komposisi middleware model *onion* untuk pipeline Quoravel: gabungkan lapisan, jalankan secara kondisional, dan kelola grup bernama.

## Instalasi

```bash
npm install @quoravel/middleware@beta
```

## Contoh

```ts
import { compose, MiddlewareRegistry, when } from '@quoravel/middleware';
import { auth } from './middleware/auth';
import { rateLimit } from './middleware/rate-limit';

const registry = new MiddlewareRegistry().register('api', rateLimit, auth);

const pipeline = compose(
  ...registry.resolve(['api']),
  when((ctx) => ctx.request.method !== 'GET', auth),
);
```

`compose` menjaga urutan *onion*: middleware pertama membungkus seluruh handler dan wajib memanggil `next()` tepat satu kali.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
