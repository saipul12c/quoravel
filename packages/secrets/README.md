# @quoravel/secrets

Manajemen secret untuk Quoravel: enkripsi AES-256-GCM berbasis Web Crypto, penyimpanan versi in-memory, dan parsing referensi `secret://`. Tanpa dependensi eksternal.

## Instalasi

```bash
npm install @quoravel/secrets@beta
```

## Contoh

```ts
import { SecretStore, decryptSecret, encryptSecret, parseSecretReference } from '@quoravel/secrets';

const encrypted = await encryptSecret('postgres://user:pass@db/app', 'kunci-master');
const plaintext = await decryptSecret(encrypted, 'kunci-master');

const store = new SecretStore();
store.set('database/password', plaintext);
store.set('database/password', 'nilai-baru'); // menjadi versi 2

const current = store.get('database/password');
const first = store.get('database/password', 1);

const reference = parseSecretReference('secret://database/password?version=1');
```

- `encryptSecret` menurunkan kunci AES dari material kunci via SHA-256 dan memakai IV acak 12 byte.
- `SecretStore.set` selalu membuat versi baru; `get` tanpa argumen membaca versi terbaru.
- `parseSecretReference` memisahkan nama dan versi dari URL bergaya `secret://`.
- Penyimpanan bersifat in-memory; integrasi dengan vault eksternal menjadi tanggung jawab aplikasi.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
