# @quoravel/circuit-breaker

Circuit breaker untuk Quoravel dengan status **closed**, **open**, dan **half-open**. Melindungi layanan dari kegagalan berulang, memberi waktu pemulihan, dan menyediakan clock yang dapat diinjeksi untuk test deterministik.

## Instalasi

```bash
npm install @quoravel/circuit-breaker@beta
```

## Contoh

```ts
import { CircuitBreaker, CircuitOpenError } from '@quoravel/circuit-breaker';

const breaker = new CircuitBreaker({
  failureThreshold: 3,
  successThreshold: 2,
  resetTimeout: 10_000,
  onStateChange: (from, to) => console.log(`${from} -> ${to}`),
});

try {
  const data = await breaker.execute(() =>
    fetch('https://api.example.com').then((response) => response.json()),
  );
  console.log(data);
} catch (error) {
  if (error instanceof CircuitOpenError) {
    console.log('sirkuit terbuka sampai', error.retryAt);
  }
}
```

- `execute` menjalankan operasi saat sirkuit tertutup dan mencatat sukses/gagal.
- Setelah `failureThreshold` kegagalan beruntun, sirkuit terbuka dan menolak operasi.
- Setelah `resetTimeout`, sirkuit menjadi half-open; `successThreshold` keberhasilan menutupnya kembali.
- `CircuitOpenError.retryAt` menunjukkan kapan operasi boleh dicoba lagi.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
