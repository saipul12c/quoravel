# @quoravel/client

HTTP client berbasis `fetch` untuk browser maupun server: respons bertipe, helper JSON, serialisasi query, interceptor, timeout, dan `HttpError` terstruktur.

## Instalasi

```bash
npm install @quoravel/client@beta
```

## Contoh

```ts
import { createClient, HttpError } from '@quoravel/client';

const api = createClient({
  baseUrl: '/api',
  headers: () => ({ 'x-csrf-token': readCsrfToken() }),
}).use(({ url, init }) => ({
  url,
  init: { ...init, headers: { ...(init.headers as Record<string, string>), 'x-request-id': crypto.randomUUID() } },
}));

try {
  const posts = await api.get<{ data: Post[] }>('/posts', { query: { page: 1, tag: ['ts', 'ui'] } });
} catch (error) {
  if (error instanceof HttpError) console.log(error.status, error.body);
}
```

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
