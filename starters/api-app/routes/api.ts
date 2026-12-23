import type { Application } from '@quoravel/core';
import type { Router } from '@quoravel/http';
import { requireToken } from '../app/Support/auth';
import { rateLimit } from '@quoravel/security';
import {
  destroy,
  index,
  show,
  store,
  update,
} from '../app/Http/Controllers/PostController';

export function registerApiRoutes(router: Router, _app: Application): void {
  router.get('/api/posts', index);
  router.get('/api/posts/:id', show);

  router.post('/api/posts', store, { middleware: [rateLimit({ limit: 30 }), requireToken] });
  router.put('/api/posts/:id', update, { middleware: [rateLimit({ limit: 30 }), requireToken] });
  router.patch('/api/posts/:id', update, { middleware: [rateLimit({ limit: 30 }), requireToken] });
  router.delete('/api/posts/:id', destroy, { middleware: [rateLimit({ limit: 30 }), requireToken] });
}
