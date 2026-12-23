# @quoravel/request

Abstraksi HTTP request berbasis **Web `Request`** untuk Quoravel. Menambah parsing query string, akses header yang jelas, helper body JSON, dan override immutable tanpa bergantung pada API Node.

## Instalasi

```bash
npm install @quoravel/request@beta
```

## Contoh

```ts
import { createRequest, HttpRequest } from '@quoravel/request';

const request = createRequest('https://api.example.com/users?page=2', {
  headers: { accept: 'application/json' },
});

console.log(request.queryParam('page')); // "2"
console.log(request.query()); // { page: "2" }

const payload = HttpRequest.json('https://api.example.com/users', { name: 'Quoravel' });
const body = await payload.json<{ name: string }>(); // { name: 'Quoravel' }

const authorized = request.with({ headers: { authorization: 'Bearer token' } });
const response = await fetch(authorized.toRequest());
```

- `HttpRequest.from` / `createRequest` membungkus `Request` apa pun.
- `HttpRequest.json` menyiapkan request JSON dengan `content-type` yang aman.
- `query` dan `queryParam` membaca parameter URL.
- `with` menghasilkan request baru; request asal tidak berubah.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
