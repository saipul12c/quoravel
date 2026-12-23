# @quoravel/load-balancer

Pemilihan endpoint yang sadar kesehatan untuk Quoravel. Mendukung **round-robin**, **weighted round-robin**, **random**, dan **least-connections**, lengkap dengan pelacakan request aktif.

## Instalasi

```bash
npm install @quoravel/load-balancer@beta
```

## Contoh

```ts
import { LoadBalancer } from '@quoravel/load-balancer';

const balancer = new LoadBalancer(
  [
    { id: 'https://api-a.example.com', weight: 3 },
    { id: 'https://api-b.example.com', weight: 1 },
  ],
  { strategy: 'weighted' },
);

const endpoint = balancer.pick();
if (endpoint) {
  balancer.acquire(endpoint.id);
  try {
    await fetch(endpoint.id);
  } finally {
    balancer.release(endpoint.id);
  }
}

balancer.markHealthy('https://api-a.example.com', false);
```

- `pick` hanya memilih endpoint sehat dan mengembalikan `undefined` bila semuanya tidak tersedia.
- `acquire` / `release` menjaga jumlah request aktif untuk strategi least-connections.
- `markHealthy` mengeluarkan atau mengembalikan endpoint ke rotasi.
- `add` dan `remove` mengubah daftar endpoint secara dinamis.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
