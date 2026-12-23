# @quoravel/cookies

Parsing `Cookie`, serialisasi `Set-Cookie`, dan **cookie jar** in-memory untuk Quoravel. Bekerja pada string header sehingga aman dipakai di browser, edge, maupun Node.

## Instalasi

```bash
npm install @quoravel/cookies@beta
```

## Contoh

```ts
import { CookieJar, parseCookieHeader, serializeCookie } from '@quoravel/cookies';

parseCookieHeader('theme=dark; lang=id'); // { theme: 'dark', lang: 'id' }

serializeCookie('session', 'abc123', {
  path: '/',
  httpOnly: true,
  secure: true,
  sameSite: 'lax',
  maxAge: 3600,
});

const jar = new CookieJar('theme=dark');
jar.set('lang', 'id', { path: '/' });
jar.get('theme'); // "dark"
jar.toHeader(); // "theme=dark; lang=id"
jar.delete('theme');
```

- `parseCookieHeader` mendekode nilai dengan aman (nilai rusak dikembalikan apa adanya).
- `serializeCookie` memvalidasi nama dan menulis atribut `Path`, `Domain`, `Max-Age`, `Expires`, `Secure`, `HttpOnly`, dan `SameSite`.
- `CookieJar` mengelola banyak cookie sekaligus dan dapat menghasilkan header request maupun `Set-Cookie`.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
