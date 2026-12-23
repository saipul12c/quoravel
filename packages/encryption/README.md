# @quoravel/encryption

Utilitas kriptografi berbasis Web Crypto untuk Quoravel: enkripsi AES-GCM, hash SHA-256, byte acak, dan perbandingan waktu konstan.

## Instalasi

```bash
npm install @quoravel/encryption@beta
```

## Contoh

```ts
import { decrypt, encrypt, generateKey, importKey, sha256 } from '@quoravel/encryption';

const { key, raw } = await generateKey();
const payload = await encrypt('rahasia', key);
const plaintext = await decrypt(payload, key); // 'rahasia'

const restored = await importKey(raw);
await decrypt(payload, restored); // tetap 'rahasia'

await sha256('rahasia'); // hash SHA-256 heksadesimal
```

- `generateKey()` membuat kunci AES-256 dan mengekspor versi mentah Base64.
- `encrypt()` menghasilkan IV acak 12 byte per pemanggilan.
- `importKey()` memulihkan kunci dari secret manager.
- `constantTimeEqual()` membandingkan dua buffer tanpa bocor lewat waktu.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
