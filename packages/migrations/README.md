# @quoravel/migrations

Manajemen migrasi database untuk Quoravel: registrasi migrasi, eksekusi per batch, rollback batch terakhir, dan laporan status. Paket ini mandiri — adapter koneksi cukup menyediakan `exec(sql)`.

## Instalasi

```bash
npm install @quoravel/migrations@beta
```

## Contoh

```ts
import { Migrator, defineMigration } from '@quoravel/migrations';
import type { MigrationAdapter, MigrationRecord } from '@quoravel/migrations';

declare const adapter: MigrationAdapter;
declare const records: MigrationRecord[];

const createUsers = defineMigration({
  id: '20260101000000_create_users',
  async up({ adapter }) {
    await adapter.exec('create table users (id integer primary key, email text not null)');
  },
  async down({ adapter }) {
    await adapter.exec('drop table users');
  },
});

const migrator = new Migrator(adapter, records);
migrator.register(createUsers);

await migrator.up(); // menerapkan semua migrasi tertunda
await migrator.down(); // membatalkan batch terakhir
console.log(migrator.status());
```

- Migrasi diurutkan berdasarkan `id`, sehingga timestamp di awal id memberi urutan kronologis.
- `up` mengelompokkan migrasi ke dalam batch baru; `down` membatalkan satu batch terakhir.
- `plan()` menampilkan batch berikutnya beserta migrasi yang tertunda.
- `status()` menandai setiap migrasi terdaftar: sudah diterapkan atau belum.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
