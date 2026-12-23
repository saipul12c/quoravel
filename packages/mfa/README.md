# @quoravel/mfa

Multi-factor authentication untuk Quoravel: kode TOTP/HOTP sesuai RFC 4226/6238, secret Base32, dan recovery code sekali pakai. Seluruh implementasi memakai Web Crypto tanpa dependensi eksternal.

## Instalasi

```bash
npm install @quoravel/mfa@beta
```

## Contoh

```ts
import { generateRecoveryCodes, generateTotp, generateTotpSecret, verifyTotp } from '@quoravel/mfa';

const secret = generateTotpSecret(); // Base32, simpan terenkripsi
const code = await generateTotp(secret); // kode 6 digit untuk step saat ini

const valid = await verifyTotp(secret, code, { window: 1 });
const recoveryCodes = generateRecoveryCodes(); // simpan sebagai hash
```

- `generateTotpSecret` membuat 20 byte acak dalam encoding Base32.
- `generateTotp` dan `verifyTotp` menerima `period`, `digits`, dan `now` untuk pengujian.
- `verifyTotp` memeriksa satu step sebelum dan sesudahnya secara default (toleransi clock drift).
- `generateRecoveryCodes` hanya membuat kode; hashing dan penyimpanan menjadi tanggung jawab aplikasi.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
