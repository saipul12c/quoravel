# @quoravel/multiregion

Infrastruktur multi-region untuk Quoravel: registri region, penghitungan jarak geografis, pemilihan region terdekat, kuorum replika, dan failover.

## Instalasi

```bash
npm install @quoravel/multiregion@beta
```

## Contoh

```ts
import { RegionRegistry, distanceKm } from '@quoravel/multiregion';

const regions = new RegionRegistry({ mode: 'active-active', minReplicas: 2, maxLagMs: 30_000 })
  .register({
    id: 'jakarta',
    provider: 'self-hosted',
    location: 'Jakarta',
    latitude: -6.2,
    longitude: 106.8,
    status: 'healthy',
    priority: 1,
  })
  .register({
    id: 'singapore',
    provider: 'self-hosted',
    location: 'Singapore',
    latitude: 1.35,
    longitude: 103.82,
    status: 'healthy',
    priority: 2,
  });

regions.nearest({ latitude: -6.1, longitude: 106.9 }, true)?.id; // 'jakarta'
regions.hasQuorum(); // true
regions.failover('jakarta')?.id; // 'singapore'

distanceKm({ latitude: -6.2, longitude: 106.8 }, { latitude: 1.35, longitude: 103.82 }); // ~900 km
```

- `RegionRegistry` menyimpan region unik dan memvalidasi duplikat.
- `nearest()` memakai formula haversine dan dapat membatasi ke region sehat.
- `failover()` menandai region bermasalah lalu mempromosikan kandidat berprioritas terkecil.
- `hasQuorum()` dan `isReplicationFresh()` memeriksa kebijakan replikasi.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
