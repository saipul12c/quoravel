# @quoravel/retry

Kebijakan retry untuk Quoravel dengan **exponential backoff**, jitter, batas delay, keputusan retry kustom, dan dukungan `AbortSignal`. Perhitungan delay murni sehingga mudah diuji.

## Instalasi

```bash
npm install @quoravel/retry@beta
```

## Contoh

```ts
import { computeDelay, retry } from '@quoravel/retry';

const data = await retry(
  async (attempt) => {
    const response = await fetch('https://api.example.com/data');
    if (!response.ok) throw new Error(`HTTP ${response.status} (percobaan ${attempt})`);
    return response.json();
  },
  {
    attempts: 5,
    baseDelay: 200,
    maxDelay: 5_000,
    shouldRetry: (error, attempt) => attempt < 5,
    onRetry: (error, attempt, delay) => console.log({ attempt, delay, error }),
  },
);

computeDelay(3, { baseDelay: 100, jitter: false }); // 400
```

- `retry` menerima operasi async yang diberi nomor percobaan (1-based).
- `shouldRetry` dapat mengembalikan `false`, `true`, atau angka untuk menimpa delay.
- `computeDelay` menghitung backoff `baseDelay * factor ** (attempt - 1)` dengan batas `maxDelay`.
- `signal` membatalkan operasi atau masa tunggu; `sleep` dapat diganti saat test.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
