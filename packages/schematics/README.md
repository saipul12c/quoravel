# @quoravel/schematics

Transformasi proyek Quoravel pada pohon berkas virtual: aturan dapat mengganti nama, memindahkan, menulis ulang, dan menghapus berkas sebelum perubahan diterapkan ke disk.

## Instalasi

```bash
npm install @quoravel/schematics@beta
```

## Contoh

```ts
import { runSchematic, type SchematicRule } from '@quoravel/schematics';

const moveTests: SchematicRule = (tree, context) => {
  for (const path of tree.paths()) {
    if (path.endsWith('.test.ts')) {
      tree.rename(path, path.replace(/\.test\.ts$/, '.spec.ts'));
      context.log(`diubah: ${path}`);
    }
  }
};

const { tree, changes, logs } = runSchematic(
  [{ path: 'src/user.test.ts', content: 'export {};\n' }],
  [moveTests],
  'apps/web',
);

// changes: [{ kind: 'create', path: 'src/user.spec.ts' }, { kind: 'delete', path: 'src/user.test.ts' }]
// logs: ['diubah: src/user.test.ts']
```

- `Tree` menyimpan berkas di memori dengan `get`, `write`, `rename`, dan `delete`.
- `runSchematic` menjalankan aturan berurutan lalu mengembalikan `diff` sebelum/sesudah.
- `normalizePath` menyamakan pemisah jalur agar konsisten lintas platform.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
