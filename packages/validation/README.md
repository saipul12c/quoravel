# @quoravel/validation

Validasi data berbasis skema yang composable dan type-safe, tanpa dependensi runtime.

## Instalasi

```bash
npm install @quoravel/validation@beta
```

## Contoh

```ts
import { object, string, number, array, enumOf } from '@quoravel/validation';

const createUser = object({
  name: string({ min: 2, max: 80, trim: true }),
  email: string({ email: true }),
  age: number({ min: 0, integer: true }).optional(),
  role: enumOf(['admin', 'member'] as const).default('member'),
  tags: array(string({ max: 24 }), { max: 5 }).default([]),
});

const result = createUser.validate(input);
if (!result.ok) {
  console.log(result.fields); // { email: ['Format email tidak valid.'] }
} else {
  result.value; // bertipe { name: string; email: string; age?: number; ... }
}
```

Skema tersedia: `string`, `number`, `boolean`, `literal`, `enumOf`, `array`, `object`, `record`, `union`, `any`, `unknown`, dengan kombinator `.optional()`, `.nullable()`, `.default()`, `.transform()`, dan `.refine()`.

`ValidationError` membawa `issues` dan `fields` sehingga dapat dipetakan langsung ke response `VALIDATION_ERROR` pada `@quoravel/api`.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
