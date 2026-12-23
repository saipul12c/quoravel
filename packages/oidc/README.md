# @quoravel/oidc

Helper OpenID Connect untuk Quoravel: memetakan dokumen discovery, mendekode ID token, dan memvalidasi klaim standar. Verifikasi tanda tangan token diserahkan ke lapisan JWT.

## Instalasi

```bash
npm install @quoravel/oidc@beta
```

## Contoh

```ts
import { decodeIdToken, parseDiscovery, validateClaims } from '@quoravel/oidc';

const discovery = parseDiscovery({
  issuer: 'https://auth.example.com',
  authorization_endpoint: 'https://auth.example.com/authorize',
  token_endpoint: 'https://auth.example.com/token',
  jwks_uri: 'https://auth.example.com/jwks',
});

const claims = decodeIdToken(idToken);
const result = validateClaims(claims, {
  issuer: discovery.issuer,
  audience: 'client-123',
  nonce: 'nonce-dari-sesi',
});

if (!result.valid) {
  console.error(result.errors);
}
```

- `parseDiscovery` melempar error bila field wajib tidak lengkap.
- `decodeIdToken` hanya mendekode payload; tanda tangan wajib diverifikasi terpisah.
- `validateClaims` memeriksa `exp`, `iat`, `iss`, `aud`, dan `nonce` dengan toleransi clock skew.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
