# @quoravel/repository

Pola repository untuk Quoravel: satu kontrak CRUD + kriteria query, implementasi in-memory untuk pengujian, dan helper pencocokan serta pengurutan. Implementasi berbasis database cukup memenuhi kontrak `Repository`.

## Instalasi

```bash
npm install @quoravel/repository@beta
```

## Contoh

```ts
import { InMemoryRepository } from '@quoravel/repository';

interface User {
  id: number;
  name: string;
  active: boolean;
}

const users = new InMemoryRepository<User>(
  [
    { id: 1, name: 'Ana', active: true },
    { id: 2, name: 'Budi', active: false },
  ],
  'User',
);

await users.save({ id: 3, name: 'Citra', active: true });

const active = await users.all({
  where: { active: true },
  orderBy: { field: 'name', direction: 'asc' },
  limit: 10,
});
const total = await users.count({ where: { active: true } });
const ana = await users.findOrFail(1);
await users.delete(2);
```

- `find` mengembalikan `null` bila tidak ada; `findOrFail` melempar `EntityNotFoundError`.
- `all` mendukung `where`, `orderBy`, `limit`, dan `offset`.
- `count` menghitung entitas yang cocok dengan `where`.
- `save` melakukan upsert berdasarkan `id`; `delete` mengembalikan `boolean`.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
