# @quoravel/icons

Sistem ikon SVG untuk Quoravel: definisi ikon, registry, dan renderer markup yang aksesibel. Tanpa dependensi framework maupun DOM sehingga ikon bisa dirender di server.

## Instalasi

```bash
npm install @quoravel/icons@beta
```

## Contoh

```ts
import { IconRegistry, renderIcon } from '@quoravel/icons';

const registry = new IconRegistry();

registry.register({
  name: 'check',
  paths: [{ d: 'M20 6 9 17l-5-5' }],
  defaults: { size: 20, strokeWidth: 2 },
});

registry.has('check'); // true
registry.list(); // ['check']

const svg = registry.render('check', { title: 'Selesai', color: 'currentColor' });
// <svg ...><title>Selesai</title><path ... /></svg>

const decorative = renderIcon({ name: 'dot', paths: [{ d: 'M12 12h.01', strokeWidth: 3 }] });
```

- `title` membuat ikon berperan `img`; tanpa `title` ikon dianggap dekoratif.
- `defaults` pada definisi dapat ditimpa per pemanggilan render.
- `IconRegistry` menyimpan ikon berdasarkan nama dan aman dipakai berulang.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
