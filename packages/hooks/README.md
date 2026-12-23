# @quoravel/hooks

Registry lifecycle hooks berbasis **action** dan **filter** untuk Quoravel. Dipakai oleh `@quoravel/kernel`, service provider, dan plugin untuk menyisipkan perilaku pada titik-titik siklus hidup aplikasi.

## Instalasi

```bash
npm install @quoravel/hooks@beta
```

## Contoh

```ts
import { createHooks } from '@quoravel/hooks';

const hooks = createHooks();

hooks.addAction('app.booted', (app) => {
  console.log('aplikasi siap', app);
});

hooks.addFilter('config.value', (value: number) => value * 2, { priority: 5 });

await hooks.runAction('app.booted', { name: 'demo' });
const doubled = await hooks.applyFilters('config.value', 21); // 42
```

- `addAction` / `runAction` menjalankan efek samping.
- `addFilter` / `applyFilters` menyalurkan nilai melalui rantai transformasi.
- Prioritas lebih kecil dijalankan lebih dulu; urutan pendaftaran menjadi penentu saat prioritas sama.
- Setiap pendaftaran mengembalikan fungsi `unhook()`.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
