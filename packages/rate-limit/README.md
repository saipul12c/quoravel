# @quoravel/rate-limit

Rate limiting berbasis **token bucket** per kunci untuk Quoravel. Mendukung burst, refill bertahap, clock yang dapat diinjeksi untuk test, dan helper header respons standar.

## Instalasi

```bash
npm install @quoravel/rate-limit@beta
```

## Contoh

```ts
import { TokenBucketLimiter, rateLimitHeaders } from '@quoravel/rate-limit';

const limiter = new TokenBucketLimiter({ limit: 60, window: 60_000 });

const result = limiter.consume('user:42');

if (result.allowed) {
  console.log(`${result.remaining} token tersisa`);
} else {
  console.log(`coba lagi dalam ${result.retryAfter} ms`);
}

const headers = rateLimitHeaders(result);
// { 'x-ratelimit-limit': '60', 'x-ratelimit-remaining': '59', 'x-ratelimit-reset': ... }
```

- `consume` mengambil token dan mengembalikan status `allowed`, `remaining`, `reset`, serta `retryAfter`.
- `peek` membaca status tanpa mengurangi token.
- `reset(key)` membersihkan satu bucket; `reset()` membersihkan semuanya.
- `rateLimitHeaders` menyiapkan header `X-RateLimit-*` dan `Retry-After` saat ditolak.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
