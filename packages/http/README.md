# @quoravel/http

Radix router, abstraksi request/response, middleware pipeline, HTTP kernel, error handler, dan adapter server Node.js.

## Instalasi

```bash
npm install @quoravel/http@beta
```

## Contoh

```ts
import { Router, HttpKernel, serve } from '@quoravel/http';
import { Application } from '@quoravel/core';

const app = new Application();
const router = new Router();
router.get('/halo/:nama', (ctx) => ctx.json({ halo: ctx.param('nama') }));

const kernel = new HttpKernel({ router, container: app });
serve(kernel, { port: 3000 });
```

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
