# @quoravel/token

Utilitas token bertanda tangan untuk Quoravel: token ringkas berbentuk JWT dengan HMAC-SHA-256 dari Web Crypto, helper base64url, dan pemeriksaan klaim. Tanpa dependensi eksternal.

## Instalasi

```bash
npm install @quoravel/token@beta
```

## Contoh

```ts
import { createToken, decodeToken, verifyToken } from '@quoravel/token';

const token = await createToken(
  { sub: 'user-1' },
  'rahasia-minimal-32-karakter',
  { ttlSeconds: 900, issuer: 'quoravel', audience: 'api' },
);

const payload = decodeToken(token); // tanpa verifikasi tanda tangan

const result = await verifyToken(token, 'rahasia-minimal-32-karakter', {
  issuer: 'quoravel',
  audience: 'api',
});

if (result.valid) {
  console.log(result.payload.sub);
}
```

- Algoritma yang dipakai adalah `HS256`.
- `decodeToken` hanya membaca payload; jangan percaya isinya sebelum `verifyToken` berhasil.
- `verifyToken` memeriksa tanda tangan dengan perbandingan waktu konstan, lalu `exp`, `iss`, dan `aud`.
- Toleransi clock skew default 60 detik dan dapat diatur lewat `clockSkewSeconds`.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
