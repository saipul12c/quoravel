# @quoravel/response

Helper untuk membuat **Web `Response`** dengan rapi: JSON, teks, HTML, redirect, `204 No Content`, dan envelope error yang konsisten. Isomorphic dan tanpa dependensi eksternal.

## Instalasi

```bash
npm install @quoravel/response@beta
```

## Contoh

```ts
import { error, html, json, noContent, redirect, withResponseHeaders } from '@quoravel/response';

const created = json({ id: 1, name: 'Quoravel' }, { status: 201 });
const page = html('<h1>Halo</h1>');
const moved = redirect('/login', 303);
const empty = noContent();
const failure = error('Tidak ditemukan', 404);
const uncached = withResponseHeaders(created, { 'cache-control': 'no-store' });
```

- `json`, `text`, dan `html` mengisi `content-type` bila belum ada.
- `redirect` mendukung status `301`, `302`, `303`, `307`, dan `308`.
- `error` membentuk `{ error: { message, details? } }`.
- `withResponseHeaders` menyalin response lalu menggabungkan header tambahan.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
