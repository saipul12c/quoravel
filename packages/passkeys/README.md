# @quoravel/passkeys

Blok bangunan WebAuthn/passkey untuk Quoravel: pembuatan challenge, penyusun opsi registrasi dan autentikasi, serta registry kredensial in-memory dengan pemeriksaan signature counter.

## Instalasi

```bash
npm install @quoravel/passkeys@beta
```

## Contoh

```ts
import {
  PasskeyRegistry,
  buildAuthenticationOptions,
  buildRegistrationOptions,
  createChallenge,
} from '@quoravel/passkeys';

const registration = buildRegistrationOptions({
  rpId: 'app.example.com',
  rpName: 'Quoravel',
  user: { id: 'user-1', name: 'budi@example.com', displayName: 'Budi' },
});

const authentication = buildAuthenticationOptions({
  rpId: 'app.example.com',
  challenge: createChallenge(),
  allowCredentialIds: ['credential-1'],
  userVerification: 'required',
});

const registry = new PasskeyRegistry();
registry.add({
  id: 'credential-1',
  userId: 'user-1',
  publicKey: 'base64-public-key',
  signCount: 0,
  createdAt: Date.now(),
  lastUsedAt: null,
});

registry.touch('credential-1', 1);
```

- `createChallenge` memakai `crypto.getRandomValues` dan menghasilkan base64url.
- `buildRegistrationOptions` menyertakan algoritma ES256 dan RS256.
- `touch` mengembalikan `false` bila counter tidak naik, indikasi kemungkinan kloning kredensial.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
