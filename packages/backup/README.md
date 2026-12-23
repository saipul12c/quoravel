# @quoravel/backup

Orkestrasi backup dan restore untuk Quoravel: baca dari banyak sumber, simpan ke target, verifikasi checksum, dan pangkas arsip lama.

## Instalasi

```bash
npm install @quoravel/backup@beta
```

## Contoh

```ts
import { BackupService, createMemoryTarget } from '@quoravel/backup';

const backups = new BackupService(createMemoryTarget());

const manifest = await backups.create(
  [{ name: 'database', read: async () => new TextEncoder().encode('dump') }],
  { label: 'nightly', retain: 7 },
);

await backups.restore(manifest.id, [
  { name: 'database', write: async (data) => console.log('restored', data.length) },
]);

await backups.prune(3); // sisakan tiga arsip terbaru
```

- `BackupSource` dan sink restore memisahkan pembacaan data dari pemulihannya.
- `BackupTarget` menyimpan arsip lengkap dengan manifest dan checksum FNV-1a.
- `restore()` menolak arsip yang checksum-nya tidak cocok.
- `prune()` menghapus arsip terlama berdasarkan `createdAt`.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
