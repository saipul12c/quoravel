# @quoravel/unit-of-work

Pola Unit of Work untuk Quoravel: kumpulkan perubahan entity (`new`, `dirty`, `removed`) lalu terapkan semuanya dalam satu transaksi. Perubahan yang tidak ditandai manual tetap terdeteksi lewat perbandingan snapshot saat `commit`.

## Instalasi

```bash
npm install @quoravel/unit-of-work@beta
```

## Contoh

```ts
import { UnitOfWork } from '@quoravel/unit-of-work';
import type { UnitOfWorkPort } from '@quoravel/unit-of-work';

declare const port: UnitOfWorkPort;

const uow = new UnitOfWork();

const ana = uow.register({ id: 1, name: 'Ana' }, 'new');
const budi = uow.register({ id: 2, name: 'Budi' }); // 'clean'

budi.name = 'Budi Santoso'; // terdeteksi otomatis saat commit
uow.markDirty(budi); // atau tandai manual
uow.remove({ id: 3, name: 'Citra' });

const result = await uow.commit(port);
// { inserted: 1, updated: 1, deleted: 1 }
```

`UnitOfWorkPort` cukup menyediakan empat operasi transaksi:

```ts
const port: UnitOfWorkPort = {
  begin: () => driver.begin(),
  persist: (change) => applyChange(change), // insert/update/delete
  commit: () => driver.commit(),
  rollback: () => driver.rollback(),
};
```

- `register` melacak entity dan menyimpan snapshot awalnya.
- `detectChanges` menandai entity `clean` yang berubah menjadi `dirty`.
- `getChanges` mengembalikan daftar `{ type, entity }` siap dipersist.
- `commit` melakukan rollback otomatis bila salah satu persist gagal, dan mengosongkan pelacakan setelah sukses.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
