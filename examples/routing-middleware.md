# Routing dan middleware

Route handler menerima context request dan mengembalikan `Response`.

```ts
import { Router } from '@quoravel/http';

const router = new Router();
router.get('/health', (ctx) => ctx.json({ status: 'ok' }));
router.get('/users/:id', (ctx) => ctx.json({ id: ctx.param('id') }));
```

Middleware dapat membungkus response untuk logging, keamanan, atau pengukuran
durasi. Jangan mempercayai header identitas dari klien tanpa konfigurasi trusted
proxy.
