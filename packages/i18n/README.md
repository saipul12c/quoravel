# @quoravel/i18n

Internasionalisasi ringan untuk Quoravel: katalog pesan bertingkat, fallback antar-locale, dan interpolasi placeholder `{nama}`. Framework-agnostic.

## Instalasi

```bash
npm install @quoravel/i18n@beta
```

## Contoh

```ts
import { createTranslator } from '@quoravel/i18n';

const t = createTranslator({
  locale: 'id',
  messages: {
    greeting: 'Halo, {name}!',
    nav: { home: 'Beranda', settings: 'Pengaturan' },
    items: 'Anda punya {count} item',
  },
  fallbackLocale: 'en',
  fallbackMessages: {
    nav: { home: 'Home', settings: 'Settings' },
  },
});

t.t('greeting', { name: 'Sari' }); // 'Halo, Sari!'
t.t('nav.home'); // 'Beranda'
t.t('nav.missing'); // 'nav.missing' (key dikembalikan)
t.has('items'); // true

t.addMessages('id', { nav: { profile: 'Profil' } });
t.setLocale('id');
```

- Key bertingkat ditulis dengan titik, misalnya `nav.home`.
- Locale fallback dipakai saat key tidak ada di locale aktif.
- `setLocale` hanya menerima locale yang sudah terdaftar.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
