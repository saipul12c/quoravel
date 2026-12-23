# @quoravel/api

Helper pengembangan API REST untuk Quoravel: envelope JSON standar, metadata pagination, transformasi resource, pembacaan bearer token, dan respons error yang konsisten dengan envelope kontrak bersama.

## Instalasi

```bash
npm install @quoravel/api@beta
```

## Contoh

```ts
import { created, ok, paginate, validationFailed } from '@quoravel/api';

router.get('/posts', async (ctx) => {
  const posts = await postRepository.paginate(page, perPage);
  return ok(paginate(posts.items, { page, perPage, total: posts.total }).data);
});

router.post('/posts', async (ctx) => {
  const parsed = schema.validate(await ctx.input());
  if (!parsed.ok) return validationFailed(parsed.fields);
  return created(await postRepository.create(parsed.value));
});
```

Seluruh response memakai bentuk `{ data }`, `{ data, meta }`, atau `{ error: { code, message, fields? } }` sesuai `docs/ARCHITECTURE.md` §7.2.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
