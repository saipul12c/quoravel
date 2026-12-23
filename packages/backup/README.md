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
const manifest = await backups.create([
  { name: 'database', read: async () => new TextEncoder().encode('dump') },
  { name: 'uploads', read: async () => new TextEncoder().encode('file-bytes') },
], { label: 'nightly', retain: 7 });
await backups.restore(manifest.id, [
  { name: 'database', write: async (data) => console.log('database', data.length) },
  { name: 'uploads', write: async (data) => console.log('uploads', data.length) },
]);
await backups.prune(3);
```

- Setiap sumber disimpan terpisah dan dipulihkan ke sink dengan nama yang sama.
- Nama sumber dan sink harus unik; restore multi-sumber menolak sink yang hilang atau tidak cocok.
- Arsip lama dengan satu payload tetap dapat dipulihkan ke satu sink.
- Checksum FNV-1a 32-bit hanya mendeteksi kerusakan tidak disengaja; bukan tanda tangan kriptografis.
- Target in-memory hanya untuk pengembangan dan pengujian; gunakan adapter persisten untuk produksi.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
