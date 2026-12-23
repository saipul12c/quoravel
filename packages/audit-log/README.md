# @quoravel/audit-log

Jejak audit untuk Quoravel: entri append-only, redaksi metadata sensitif, kueri berfilter, dan ekspor JSON Lines. Penyimpanan in-memory; implementasikan `AuditSink` untuk mengirim entri ke database atau agregator log.

## Instalasi

```bash
npm install @quoravel/audit-log@beta
```

## Contoh

```ts
import { createAuditLogger } from '@quoravel/audit-log';

const audit = createAuditLogger();

await audit.record({
  action: 'user.login',
  actor: { id: 'user-1', type: 'user' },
  outcome: 'success',
  metadata: { ip: '203.0.113.1', password: 'rahasia' }, // password menjadi [REDACTED]
});

const entries = audit.query({ actorId: 'user-1', limit: 10 });
console.log(audit.count());
console.log(audit.toJSONL());
```

- Kunci metadata seperti `password`, `token`, `secret`, dan `apiKey` otomatis diredaksi.
- `query` mendukung filter `actorId`, `action`, `outcome`, `since`, `until`, dan `limit`.
- `AuditSink.append` boleh sinkron atau asinkron dan dipanggil berurutan saat `record`.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
