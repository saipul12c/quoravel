# @quoravel/codegen

Generator kode TypeScript untuk Quoravel: mendeskripsikan model sekali, lalu menghasilkan interface, type alias, dan string union yang siap ditulis ke berkas.

## Instalasi

```bash
npm install @quoravel/codegen@beta
```

## Contoh

```ts
import { generateInterface, generateUnion, generateFiles } from '@quoravel/codegen';

const user = {
  name: 'User',
  fields: [
    { name: 'id', type: 'string', doc: 'Primary key.' },
    { name: 'email', type: 'string' },
    { name: 'age', type: 'number', optional: true },
  ],
} as const;

const source = generateInterface(user);
// export interface User {
//   /** Primary key. */
//   id: string;
//   email: string;
//   age?: number;
// }

const status = generateUnion('UserStatus', ['active', 'suspended']);
// export type UserStatus = 'active' | 'suspended';

const files = generateFiles([user]); // [{ path: 'User.ts', content: source }]
```

- `generateInterface` membuat deklarasi interface, termasuk JSDoc per field.
- `generateTypeAlias` dan `generateUnion` menghasilkan bentuk alternatif yang ringkas.
- `generateFiles` membungkus banyak model menjadi daftar berkas yang siap ditulis.
- `CodeBuilder` tersedia bila ingin menyusun potongan kode berindentasi sendiri.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
