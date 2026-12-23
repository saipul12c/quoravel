# @quoravel/auth

Sistem autentikasi berbasis guard untuk Quoravel: guard sesi dengan `UserProvider`, guard token stateless, dan `AuthManager` multi-guard.

## Instalasi

```bash
npm install @quoravel/auth@beta
```

## Contoh

```ts
import { createAuthManager, Guard } from '@quoravel/auth';

const auth = createAuthManager({
  provider: {
    findById: (id) => users.find(id),
    validate: ({ email, password }) => users.verify(email, password),
  },
});

const user = await (auth.guard('web') as Guard).attempt({ email, password });
if (!user) throw new Error('Kredensial tidak cocok');

auth.check(); // true
await auth.logout();
```

Guard token:

```ts
import { TokenGuard, decodeTokenPayload, isTokenExpired } from '@quoravel/auth';

const tokens = new TokenGuard(async (raw) => {
  const payload = decodeTokenPayload(raw);
  return payload && !isTokenExpired(payload) ? payload : null;
});
await tokens.fromToken(bearer);
```

Hashing password dan sesi tetap ditangani `@quoravel/security`.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
