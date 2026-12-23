# @quoravel/decorators

Utilitas decorator Quoravel untuk decorator standar (TC39 stage 3). Menyediakan factory decorator kelas dan metode, registry catatan dekorasi, serta komposisi decorator tanpa boilerplate berulang.

## Instalasi

```bash
npm install @quoravel/decorators@beta
```

## Contoh

```ts
import { classDecorator, DecoratorRegistry, methodDecorator } from '@quoravel/decorators';

const registry = new DecoratorRegistry();

@classDecorator('service', { registry })
class UserService {
  @methodDecorator('find', { registry })
  find(id: string): string {
    return `user:${id}`;
  }
}

console.log(registry.count()); // 2
console.log(registry.list('method')[0]?.label); // 'find'
```

- `classDecorator` / `methodDecorator` menerima label dan opsi `registry` atau `onApply`.
- `DecoratorRegistry` menyimpan catatan `{ label, kind, target, at }` yang bisa difilter.
- `compose` menggabungkan beberapa decorator kelas menjadi satu.
- Tipe konteks bersifat struktural, sehingga cocok dengan dekorator standar TypeScript tanpa mengaktifkan `experimentalDecorators`.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
