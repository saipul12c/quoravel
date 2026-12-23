# @quoravel/modules

Registrasi modul aplikasi Quoravel dengan dependensi eksplisit. Modul diurutkan secara deterministik: dependensi selalu lebih dulu, lalu urutan pendaftaran untuk modul yang tidak saling bergantung.

## Instalasi

```bash
npm install @quoravel/modules@beta
```

## Contoh

```ts
import { createModuleRegistry } from '@quoravel/modules';

const modules = createModuleRegistry([
  { name: 'database' },
  { name: 'auth', dependsOn: ['database'] },
  { name: 'billing', dependsOn: ['database', 'auth'] },
]);

for (const { definition, order } of modules.resolve()) {
  console.log(order, definition.name); // 0 database, 1 auth, 2 billing
}
```

- `register` / `registerAll` menolak nama kosong dan modul duplikat.
- `resolve` mengembalikan modul aktif dalam urutan dependensi.
- Dependensi melingkar dan dependensi yang hilang atau dinonaktifkan dilaporkan sebagai error.
- Modul dengan `enabled: false` dilewati selama tidak dibutuhkan modul lain.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
