# @quoravel/authorization

Role, permission, policy, dan gate untuk Quoravel.

## Instalasi

```bash
npm install @quoravel/authorization@beta
```

## Contoh

```ts
import { createAuthorization } from '@quoravel/authorization';

const authz = createAuthorization<{ id: number; roles: string[] }>()
  .defineRole('admin', ['*'])
  .defineRole('editor', ['posts.create', 'posts.update'])
  .definePolicy('post', {
    before: (user) => (user.roles.includes('admin') ? true : undefined),
    update: (user, post) => user.roles.includes('editor'),
  });

await authz.allows(user, 'posts.update', post); // cek berurutan: gate -> policy -> permission
await authz.authorize(user, 'posts.update', post); // melempar AuthorizationError bila ditolak
const view = authz.forUser(user);
```

## Urutan resolusi

1. Gate dengan nama ability lengkap (`posts.update`).
2. Policy bernama segmen pertama (`post`) — `before`, lalu handler aksi (`update`).
3. Permission dari role/permission pengguna (mendukung `*` dan `posts.*`).

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
