# @quoravel/registry

Registry generik untuk komponen dan layanan Quoravel. Entri dapat berupa nilai konkret atau factory lazy yang di-memoize saat pertama kali di-resolve, sehingga semua pemanggil berbagi instance yang sama.

## Instalasi

```bash
npm install @quoravel/registry@beta
```

## Contoh

```ts
import { createRegistry } from '@quoravel/registry';

interface Logger {
  log(message: string): void;
}

const services = createRegistry<Logger>();

services.register('console', { log: (message) => console.log(message) });
services.factory('silent', () => ({ log: () => {} }));

services.require('console').log('halo');
services.require('silent').log('tidak tampil');

console.log(services.keys()); // ['console', 'silent']
```

- `register` menyimpan nilai konkret; `factory` menyimpan pembuat nilai.
- `resolve` menjalankan factory sekali lalu menyimpan hasilnya; `require` melempar error bila tidak ada.
- `overwrite: true` mengganti entri yang sudah terdaftar.
- `keys`, `entries`, dan `size` membantu inspeksi isi registry.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
