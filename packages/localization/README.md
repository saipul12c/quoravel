# @quoravel/localization

Formatting sadar-locale untuk Quoravel berbasis API `Intl` bawaan platform: angka, mata uang, tanggal, waktu relatif, daftar, dan plural. Berjalan di browser maupun server tanpa dependensi tambahan.

## Instalasi

```bash
npm install @quoravel/localization@beta
```

## Contoh

```ts
import { createLocalizer } from '@quoravel/localization';

const local = createLocalizer({ locale: 'id-ID', timeZone: 'Asia/Jakarta' });

local.number(1234567.89); // '1.234.567,89'
local.currency(250000, 'IDR'); // 'Rp 250.000,00'
local.date(new Date('2026-12-23T10:00:00Z')); // '23/12/2026'
local.relativeTime(-2, 'day'); // '2 hari yang lalu'
local.list(['apel', 'jeruk']); // 'apel dan jeruk'
local.plural(3); // 'other'
```

- Semua fungsi menerima opsi `Intl` standar sehingga dapat disesuaikan.
- `fallbackLocale` dipakai otomatis bila runtime tidak mendukung locale utama.
- `timeZone` menjadi default untuk pemformatan tanggal.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
