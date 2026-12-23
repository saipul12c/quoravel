# @quoravel/context

Context aplikasi dan request untuk Quoravel. Context adalah penyimpanan nilai berbasis kunci yang mewarisi nilai dari parent-nya; request context menambahkan metadata HTTP dan dapat dilacak dengan stack.

## Instalasi

```bash
npm install @quoravel/context@beta
```

## Contoh

```ts
import { createApplicationContext, RequestContextStack } from '@quoravel/context';

const app = createApplicationContext('demo');
app.set('config', { debug: true });

const stack = new RequestContextStack();
const dispose = stack.push(app.request({ method: 'GET', path: '/users' }));

console.log(stack.current?.get('config')); // { debug: true }
console.log(stack.current?.elapsed); // durasi request dalam milidetik

dispose();
console.log(stack.depth); // 0
```

- `set` / `get` / `require` menyimpan dan membaca nilai bertipe.
- Nilai yang tidak ada di context lokal dicari ke rantai parent.
- `RequestContext` menambahkan `request` (`method`, `path`, `id`) dan `elapsed`.
- `RequestContextStack.push` mengembalikan fungsi dispose yang aman dipanggil berulang.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
