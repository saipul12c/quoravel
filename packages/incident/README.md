# @quoravel/incident

Manajemen insiden untuk Quoravel: buka insiden dengan severity, jalankan siklus hidup `investigating` → `identified` → `monitoring` → `resolved`, dan simpan timeline perubahan status serta catatan.

## Instalasi

```bash
npm install @quoravel/incident@beta
```

## Contoh

```ts
import { createIncidentManager } from '@quoravel/incident';

const incidents = createIncidentManager();

const incident = incidents.open({
  title: 'API pembayaran down',
  severity: 'sev1',
  services: ['payments'],
  author: 'oncall',
});

incidents.update(incident.id, 'identified', 'Penyebab: koneksi database penuh.');
incidents.note(incident.id, 'Failover dijalankan.', 'oncall');
incidents.resolve(incident.id, 'Layanan pulih.');

console.log(incidents.list({ status: 'resolved' })[0]?.timeline.length);
```

- `open` membuat insiden berstatus `investigating` beserta entri timeline pertama.
- `update` mengubah status (dan mengisi `resolvedAt` saat resolved); `note` hanya menambah catatan.
- Insiden yang sudah resolved tidak dapat diubah lagi.
- `list` mendukung filter status, severity, dan layanan, terurut dari severity tertinggi.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
