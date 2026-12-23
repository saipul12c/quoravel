# @quoravel/events

Event dispatcher untuk Quoravel: listener berprioritas, wildcard, `once`, emisi aman, dan tanpa dependensi runtime.

## Instalasi

```bash
npm install @quoravel/events@beta
```

## Contoh

```ts
import { createEvents } from '@quoravel/events';

const events = createEvents();

const subscription = events.on('user.*', (payload, envelope) => {
  console.log(envelope.name, payload);
});

await events.emit('user.created', { id: 1 });

subscription.unsubscribe();
```

## Pola wildcard

| Pola | Cocok dengan |
| :--- | :--- |
| `*` | Semua event. |
| `user.*` | `user.created`, `user.deleted` (satu segmen). |
| `user.**` | `user.created`, `user.profile.updated` (semua turunan). |

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
