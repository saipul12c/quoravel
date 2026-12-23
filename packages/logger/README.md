# @quoravel/logger

Logging terstruktur untuk Quoravel: channel bernama, konteks child, redaksi rahasia, dan sink yang dapat diganti (console, JSON lines, kolektor memori).

## Instalasi

```bash
npm install @quoravel/logger@beta
```

## Contoh

```ts
import { createLogger, jsonSink, LoggerManager } from '@quoravel/logger';

const logger = createLogger({ level: 'debug', channel: 'http' })
  .child({ requestId: 'req_01H' });

logger.info('request diterima', { method: 'GET', path: '/posts' });

const manager = new LoggerManager({ level: 'info' });
manager.channel('database', { sink: jsonSink() }).warn('koneksi lambat', { ms: 1200 });
```

Nilai yang tampak seperti rahasia (`password`, `token`, `authorization`, cookie, dsb.) diredaksi otomatis sebelum ditulis.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
