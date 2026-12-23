# @quoravel/sso

Primitif Single Sign-On untuk Quoravel: registry provider, routing berdasarkan domain email, dan pengelolaan sesi in-memory. Penyimpanan permanen dan integrasi jaringan disediakan oleh aplikasi.

## Instalasi

```bash
npm install @quoravel/sso@beta
```

## Contoh

```ts
import { SsoRegistry, emailDomain } from '@quoravel/sso';

const sso = new SsoRegistry();

sso.register({
  id: 'google',
  name: 'Google Workspace',
  kind: 'oidc',
  issuer: 'https://accounts.google.com',
  domains: ['example.com'],
});

const provider = sso.resolveByEmail('budi@example.com'); // provider "google"

const session = sso.createSession(
  { providerId: 'google', subject: '1234', email: 'budi@example.com' },
  { ttlSeconds: 600 },
);

const active = sso.getSession(session.id);
console.log(emailDomain('budi@example.com')); // example.com
console.log(sso.pruneExpired());
```

- `resolveByEmail` mencocokkan domain provider, lalu jatuh ke provider default bila diberikan.
- `createSession` menolak identity yang providernya belum terdaftar.
- `getSession` otomatis menghapus sesi yang sudah kedaluwarsa.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
