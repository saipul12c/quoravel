# @quoravel/seeder

Penanaman data (seeding) database untuk Quoravel: daftarkan seeder, pilih yang ingin dijalankan, dan kosongkan tabel terkait bila diperlukan. Paket ini mandiri; operasi database disediakan lewat `SeederContext`.

## Instalasi

```bash
npm install @quoravel/seeder@beta
```

## Contoh

```ts
import { SeederRunner, defineSeeder } from '@quoravel/seeder';

const users = defineSeeder({
  name: 'users',
  tables: ['users'],
  async run({ insert, env }) {
    if (env === 'production') return;
    await insert('users', [
      { email: 'admin@example.com', role: 'admin' },
      { email: 'guest@example.com', role: 'guest' },
    ]);
  },
});

const runner = new SeederRunner({ env: 'development', insert, truncate });
runner.register(users);

await runner.run({ truncate: true }); // kosongkan tabel lalu tanam
await runner.run({ only: ['users'] }); // jalankan seeder tertentu saja
```

- Seeder selalu dijalankan urut berdasarkan `name` agar hasil deterministik.
- `truncate: true` mengosongkan tabel yang dideklarasikan `tables` sebelum `run`.
- `only` membatasi eksekusi; seeder lain dilaporkan `skipped`.
- Setiap hasil memuat `durationMs` untuk profiling singkat.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
