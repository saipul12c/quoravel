# @quoravel/router-client

Routing frontend berbasis signal `@quoravel/ui`: pencocokan pola, guard navigasi, dan history yang dapat diganti (browser atau memori untuk test/SSR).

## Instalasi

```bash
npm install @quoravel/router-client@beta
```

## Contoh

```ts
import { createRouter } from '@quoravel/router-client';

const router = createRouter(
  [
    { path: '/', name: 'home' },
    { path: '/posts/:id', name: 'post' },
    { path: '/admin/*', name: 'admin' },
  ],
  { initial: '/posts/42?tab=comments' },
);

router.addGuard((to) => {
  if (to.path.startsWith('/admin') && !isLoggedIn()) return '/login';
  return true;
});

const stop = router.start();
router.location.value; // { path: '/posts/42', name: 'post', params: { id: '42' }, query: { tab: 'comments' } }
stop();
```

`navigate()` mengembalikan `false` bila guard membatalkan, atau mengikuti redirect string yang dikembalikan guard (dengan batas 10 redirect untuk mencegah loop).

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
