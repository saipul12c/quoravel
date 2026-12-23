# @quoravel/api-keys

Manajemen siklus hidup API key untuk Quoravel: penerbitan, verifikasi, pencabutan, dan daftar key. Hanya hash SHA-256 yang disimpan; key plaintext ditampilkan sekali saat dibuat.

## Instalasi

```bash
npm install @quoravel/api-keys@beta
```

## Contoh

```ts
import { ApiKeyManager } from '@quoravel/api-keys';

const manager = new ApiKeyManager();

const { key, record } = await manager.issue({
  name: 'CI pipeline',
  scopes: [{ resource: 'deployments', actions: ['read', 'write'] }],
  ttlSeconds: 86_400,
});

const result = await manager.verify(key, { resource: 'deployments', actions: ['read'] });
if (result.valid) {
  console.log(result.record.name);
}

manager.revoke(record.id);
```

- Format key: `qk_<prefix>_<secret>`.
- `verify` mengembalikan alasan `unknown`, `revoked`, `expired`, atau `scope` saat gagal.
- `lastUsedAt` diperbarui setiap verifikasi berhasil.
- `list` mengembalikan record tanpa plaintext key.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
