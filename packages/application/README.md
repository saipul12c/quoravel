# @quoravel/application

Bootstrap dan siklus hidup aplikasi Quoravel. Menyediakan state machine sederhana (`created` → `booting` → `booted` → `stopping` → `stopped`), task bootstrap berprioritas, serta listener untuk setiap transisi.

## Instalasi

```bash
npm install @quoravel/application@beta
```

## Contoh

```ts
import { createApplication } from '@quoravel/application';

const app = createApplication('demo');

app.task({
  name: 'konfigurasi',
  priority: 5,
  run: (application) => {
    application.set('config', { debug: true });
  },
});

app.on('booted', () => console.log('aplikasi siap'));

await app.boot();
console.log(app.get<{ debug: boolean }>('config')); // { debug: true }

await app.stop();
```

- `task` mendaftarkan langkah bootstrap; prioritas lebih kecil dijalankan lebih dulu.
- `on` mengembalikan fungsi untuk berhenti berlangganan transisi.
- `set` / `get` menyimpan nilai yang dibagikan selama siklus hidup aplikasi.
- Bila sebuah task gagal, aplikasi dihentikan dan error diteruskan ulang.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
