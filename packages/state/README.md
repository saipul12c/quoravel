# @quoravel/state

Manajemen state berbasis signal `@quoravel/ui`: selector terkomputasi, watcher, subscription, dan persistensi opsional.

## Instalasi

```bash
npm install @quoravel/state@beta
```

## Contoh

```ts
import { createStore } from '@quoravel/state';

const cart = createStore({ items: [] as string[], count: 0 });

const total = cart.select((s) => s.count.value * 1000);

cart.watch(
  (s) => s.count.value,
  (value, previous) => console.log(`count: ${previous} -> ${value}`),
);

cart.patch({ items: ['buku'], count: 1 });
cart.persist({ key: 'cart', pick: (snapshot) => snapshot.items });
```

Selector menerima kumpulan signal sehingga pembacaan tetap *fine-grained*: `computed` hanya melacak field yang benar-benar dibaca.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
