# @quoravel/testing

Utilitas pengujian untuk aplikasi Quoravel: container bersih, konteks HTTP palsu, sesi in-memory, dan assertion respons ringan.

## Instalasi

```bash
npm install -D @quoravel/testing@beta
```

## Contoh

```ts
import { createTestContext, expectStatus, readJson } from '@quoravel/testing';
import { describe, expect, it } from 'vitest';
import { listPosts } from './app/Http/Controllers/PostController';

it('mengembalikan daftar post', async () => {
  const ctx = createTestContext({ url: '/posts?page=2', session: undefined });
  const response = await listPosts(ctx);
  expectStatus(response, 200);
  const body = await readJson<{ data: unknown[] }>(response);
  expect(Array.isArray(body.data)).toBe(true);
});
```

Fitur:

- `createTestContext({ method, url, body, params, query, headers, session })`
- `createTestSession({ user_id: 1 })`
- `createTestContainer()` dan `createTestApplication()`
- `readJson()`, `readText()`, `expectStatus()`

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
