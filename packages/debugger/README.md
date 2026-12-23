# @quoravel/debugger

Utilitas debugging Quoravel: channel bernama yang mengumpulkan catatan log terstruktur, timer berlabel, dan sub-channel dengan konfigurasi warisan.

## Instalasi

```bash
npm install @quoravel/debugger@beta
```

## Contoh

```ts
import { createDebug } from '@quoravel/debugger';

const debug = createDebug('app', { level: 'info' });
const router = debug.child('router');

router.info('route cocok', { path: '/users' });
router.time('render');
router.timeEnd('render'); // mis. 12
router.debug('detail'); // diabaikan karena level di bawah 'info'

console.log(debug.dump());
// [     0ms] INFO app:router route cocok {"path":"/users"}
// [    12ms] DEBUG app:router render: 12ms
```

- `debug`, `info`, `warn`, dan `error` mencatat sesuai level minimum channel.
- `time` / `timeEnd` mengukur durasi dan otomatis mencatat hasilnya.
- `child` mewarisi level, jam, dan batas penyimpanan; `filter` dan `records` membaca isi buffer.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
