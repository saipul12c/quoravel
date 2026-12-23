# @quoravel/resilience

Kebijakan resilience untuk Quoravel: retry dengan exponential backoff, circuit breaker dengan status `closed` / `open` / `half-open`, dan fallback opsional.

## Instalasi

```bash
npm install @quoravel/resilience@beta
```

## Contoh

```ts
import { CircuitBreaker, retry } from '@quoravel/resilience';

const users = await retry(() => fetch('/api/users').then((response) => response.json()), {
  retries: 3,
  baseDelayMs: 100,
  jitter: true,
  onRetry: ({ attempt, delayMs }) => console.log(`retry ${attempt} dalam ${delayMs}ms`),
});

const breaker = new CircuitBreaker({ failureThreshold: 3, resetTimeoutMs: 5_000 });
const orders = await breaker.execute(
  () => fetch('/api/orders').then((response) => response.json()),
  () => ({ cached: true }),
);

console.log(users, orders, breaker.state());
```

- `retry` mengulang operasi yang gagal dengan jeda `baseDelayMs * 2^(attempt-1)`, dibatasi `maxDelayMs`.
- `shouldRetry` dapat menolak pengulangan untuk error tertentu; `sleep` bisa diganti saat pengujian.
- `CircuitBreaker.execute` memutus panggilan setelah ambang kegagalan dan mencoba lagi setelah `resetTimeoutMs`.
- Bila circuit terbuka atau operasi gagal, `fallback` (jika ada) dipakai; jika tidak, error dilempar.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
