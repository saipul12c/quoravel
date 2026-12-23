# @quoravel/oauth

Helper OAuth 2.0 untuk Quoravel: menyusun URL otorisasi, memvalidasi callback, membuat pasangan PKCE, dan menormalkan respons token. Paket ini tidak melakukan panggilan jaringan; lapisan `fetch` tetap milik aplikasi.

## Instalasi

```bash
npm install @quoravel/oauth@beta
```

## Contoh

```ts
import {
  buildAuthorizationUrl,
  createPkcePair,
  createState,
  parseCallback,
  parseTokenResponse,
} from '@quoravel/oauth';

const pkce = await createPkcePair();
const url = buildAuthorizationUrl(
  {
    clientId: 'client-123',
    redirectUri: 'https://app.example.com/callback',
    authorizationEndpoint: 'https://auth.example.com/authorize',
    tokenEndpoint: 'https://auth.example.com/token',
    scopes: ['openid', 'profile'],
  },
  { state: createState(), codeChallenge: pkce.challenge },
);

const callback = parseCallback('code=abc&state=xyz');
const tokens = parseTokenResponse({
  access_token: 'token-abc',
  token_type: 'Bearer',
  expires_in: 3600,
  scope: 'openid profile',
});
```

- `createPkcePair` menghasilkan `verifier` dan `challenge` (S256) sesuai RFC 7636.
- `parseCallback` melempar error bila provider mengembalikan `error`.
- `parseTokenResponse` memetakan nama field snake_case menjadi camelCase.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
