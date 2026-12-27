# @quoravel/extensions

Sistem ekstensi Quoravel: memasang manifest, lalu mengaktifkan, menonaktifkan, atau menghapusnya dengan tetap menjaga batasan dependensi. Ekstensi selalu terpasang dalam keadaan nonaktif.

## Instalasi

```bash
npm install @quoravel/extensions@beta
```

## Contoh

```ts
import { createExtensions } from '@quoravel/extensions';

const extensions = createExtensions();

extensions.install({ name: 'auth' });
extensions.install({ name: 'admin', dependsOn: ['auth'] });

extensions.enable('auth');
extensions.enable('admin');

console.log(extensions.list('enabled').map((record) => record.manifest.name)); // ['auth', 'admin']

extensions.disable('admin');
extensions.uninstall('admin');
```

- `install` menolak nama kosong dan ekstensi duplikat.
- `enable` memastikan seluruh dependensi sudah terpasang dan aktif.
- `disable` dan `uninstall` menolak bila masih ada ekstensi lain yang bergantung padanya.
- `list(state?)`, `isEnabled`, dan `size` membantu inspeksi kondisi ekstensi.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
