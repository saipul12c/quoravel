# @quoravel/identity

Manajemen identitas untuk Quoravel: normalisasi email, pembuatan profil kanonik, penautan identitas eksternal, dan keanggotaan role dalam penyimpanan in-memory.

## Instalasi

```bash
npm install @quoravel/identity@beta
```

## Contoh

```ts
import { IdentityStore, createIdentity } from '@quoravel/identity';

const store = new IdentityStore();

const identity = createIdentity({ email: 'Budi@Example.com', roles: ['admin'] });
store.add(identity);

store.link(identity.id, { provider: 'google', subject: '1234' });
store.grantRole(identity.id, 'editor');
store.revokeRole(identity.id, 'admin');

const found = store.findByEmail('budi@example.com');
const external = store.findByExternalId('google', '1234');
```

- `normalizeEmail` melakukan trim dan lowercase, lalu menolak email tanpa lokal atau domain.
- `createIdentity` menghasilkan id acak, role unik, dan daftar identitas eksternal kosong.
- `IdentityStore` menjaga keunikan email dan menyediakan `link`, `grantRole`, `revokeRole`, `remove`.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
