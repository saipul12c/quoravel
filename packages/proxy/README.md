# @quoravel/proxy

Manajemen konfigurasi proxy untuk Quoravel: parsing URL proxy, format ulang dengan redaksi kredensial, header otorisasi, dan **pool** dengan rotasi serta aturan bypass. Dibangun di atas `URL` sehingga tidak terikat runtime.

## Instalasi

```bash
npm install @quoravel/proxy@beta
```

## Contoh

```ts
import { ProxyPool, formatProxy, parseProxy, proxyAuthorization } from '@quoravel/proxy';

const primary = parseProxy('http://user:pass@proxy-a.example.com:8080');

formatProxy(primary, { redact: true }); // "http://user:***@proxy-a.example.com:8080"
proxyAuthorization(primary); // "Basic dXNlcjpwYXNz"

const pool = ProxyPool.from(
  ['http://proxy-a.example.com:8080', 'socks5://proxy-b.example.com:1080'],
  { bypass: ['localhost', '*.internal.example.com'] },
);

const proxy = pool.next('https://api.example.com'); // bergilir
pool.next('https://db.internal.example.com'); // undefined (bypass)
```

- `parseProxy` menerima string atau `URL`; protokol yang didukung: `http`, `https`, `socks4`, `socks5`.
- `formatProxy` menulis ulang URL dan dapat menyembunyikan password.
- `ProxyPool.from` membangun pool dari daftar string; `next` berotasi atau memilih acak.
- `shouldBypass` mencocokkan host persis atau pola `*.domain`.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
