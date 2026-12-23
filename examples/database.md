# Database dan migrasi

Gunakan query builder untuk parameterisasi nilai. Jangan menggabungkan input
pengguna langsung ke string SQL.

```ts
import { Connection } from '@quoravel/orm';

const db = await Connection.open({ driver: 'sqlite', url: './database.sqlite' });
try {
  const rows = await db.table('users').where('active', true).orderBy('id', 'desc').get();
  console.log(rows);
} finally {
  await db.close();
}
```

Jalankan migrasi sebagai langkah deployment terkontrol, bukan dari setiap worker
aplikasi yang start bersamaan.
