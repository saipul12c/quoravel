# @quoravel/scaffolding

Perkakas scaffolding komponen Quoravel: mendaftarkan template, merender placeholder `{{name}}`, dan menghasilkan daftar berkas siap tulis.

## Instalasi

```bash
npm install @quoravel/scaffolding@beta
```

## Contoh

```ts
import { createScaffolder } from '@quoravel/scaffolding';

const scaffolder = createScaffolder([
  {
    name: 'component',
    description: 'Komponen Quoravel dasar',
    files: [
      { path: 'src/{{kebabName}}.ts', content: 'export const {{pascalName}} = () => null;\n' },
      { path: 'src/{{kebabName}}.test.ts', content: "import { {{pascalName}} } from './{{kebabName}}';\n" },
    ],
  },
]);

const files = scaffolder.render('component', { variables: { name: 'user card' } });
// [
//   { path: 'src/user-card.ts', content: 'export const UserCard = () => null;\n' },
//   { path: 'src/user-card.test.ts', content: "import { UserCard } from './user-card';\n" },
// ]
```

- `register` menambah template; `list` menampilkan semuanya.
- `render` mengisi `name`, `pascalName`, dan `kebabName` secara otomatis.
- Placeholder yang tidak punya nilai akan melempar error kecuali `strict: false`.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
