# @quoravel/tracing

Primitif distributed tracing untuk Quoravel: konteks trace, span dengan atribut dan status, tracer in-memory, serta format W3C `traceparent` untuk propagasi konteks antar layanan.

## Instalasi

```bash
npm install @quoravel/tracing@beta
```

## Contoh

```ts
import { createTracer, formatTraceparent } from '@quoravel/tracing';

const tracer = createTracer({ sampleRatio: 1 });

const span = tracer.startSpan('http.request');
span.setAttribute('http.method', 'GET');

const child = tracer.startSpan('db.query', span.context);
child.end();

const finished = span.end();
console.log(finished.durationMs);
console.log(formatTraceparent(finished.context));
```

- `startSpan` membuat span akar atau span anak bila konteks induk diberikan.
- `setAttribute` / `setStatus` memperkaya span sebelum diakhiri.
- `end` mengembalikan snapshot span dan meneruskannya ke callback `onEnd`.
- `formatTraceparent` / `parseTraceparent` menangani header propagasi W3C.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
