# @quoravel/health

Registry health check untuk Quoravel: daftarkan pemeriksaan bernama, jalankan semuanya, dan dapatkan satu laporan agregat berstatus `healthy`, `degraded`, atau `unhealthy`.

## Instalasi

```bash
npm install @quoravel/health@beta
```

## Contoh

```ts
import { createHealthRegistry } from '@quoravel/health';

const health = createHealthRegistry();

health.register('database', async () => ({ status: 'healthy', details: { latencyMs: 3 } }));
health.register('cache', () => true); // boolean: true = healthy
health.register('queue', () => 'degraded');

const report = await health.run();
console.log(report.status); // 'degraded'
console.log(report.checks.map((check) => `${check.name}: ${check.status}`));
```

- `register` mengembalikan fungsi untuk melepas pemeriksaan.
- Check boleh mengembalikan `boolean`, `HealthStatus`, `CheckOutcome`, atau Promise dari ketiganya.
- Check yang melempar error dicatat sebagai `unhealthy` beserta pesannya.
- `aggregateStatus` memakai status terburuk: satu `unhealthy` membuat laporan `unhealthy`.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
