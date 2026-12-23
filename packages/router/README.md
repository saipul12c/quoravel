# @quoravel/router

DSL routing untuk Quoravel: definisi rute terpusat dan registrasi resource RESTful di atas router radix dari `@quoravel/http`.

## Instalasi

```bash
npm install @quoravel/router@beta
```

## Contoh

```ts
import { defineRoutes, resource } from '@quoravel/router';
import { listPosts, showPost, createPost } from './app/Http/Controllers/PostController';

const router = defineRoutes((routes) => {
  routes.get('/', () => new Response('Halo Quoravel'));
  resource(routes, 'posts', { index: listPosts, show: showPost, store: createPost });
});

router.match('GET', '/posts'); // RouteMatch
```

Resource mendaftarkan:

| Aksi | Metode & path |
| :--- | :--- |
| `index` | `GET /posts` |
| `store` | `POST /posts` |
| `show` | `GET /posts/:id` |
| `update` | `PUT/PATCH /posts/:id` |
| `destroy` | `DELETE /posts/:id` |

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
