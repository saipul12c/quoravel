# @quoravel/forms

Manajemen form reaktif di atas signal `@quoravel/ui` dan skema `@quoravel/validation`: nilai, error per field, status touched/dirty, submit, dan binding input yang aman untuk SSR.

## Instalasi

```bash
npm install @quoravel/forms@beta
```

## Contoh

```ts
import { createForm } from '@quoravel/forms';
import { object, string } from '@quoravel/validation';

const form = createForm({
  initial: { email: '', password: '' },
  schema: object({ email: string({ email: true }), password: string({ min: 8 }) }),
  validateOn: 'blur',
  onSubmit: async (values) => api.post('/login', values),
});

const email = form.field('email');

<input {...email.bind()} />
{email.error() && <p>{email.error()}</p>}

await form.submit();
```

`form.errors` memakai bentuk `{ field: [pesan] }` yang sama dengan envelope `VALIDATION_ERROR`, sehingga bisa langsung dipetakan dari response server:

```ts
form.setErrors((await response.json()).error.fields);
```

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
