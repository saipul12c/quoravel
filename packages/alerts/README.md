# @quoravel/alerts

Manajemen alert untuk Quoravel: naikkan alert dengan tingkat keparahan, deduplikasi berdasarkan key, kelola siklus hidup `active` → `acknowledged` → `resolved`, dan berlangganan perubahan.

## Instalasi

```bash
npm install @quoravel/alerts@beta
```

## Contoh

```ts
import { createAlertManager } from '@quoravel/alerts';

const alerts = createAlertManager();

alerts.subscribe((alert) => console.log(`[${alert.severity}] ${alert.title}`));

alerts.raise({ title: 'Latensi tinggi', severity: 'error', key: 'latency', source: 'api' });
alerts.raise({ title: 'Latensi tinggi', severity: 'error', key: 'latency' }); // occurrences menjadi 2

alerts.acknowledge('latency');
alerts.resolve('latency');

console.log(alerts.list()[0]?.status); // 'resolved'
console.log(alerts.active()); // []
```

- `raise` membuat alert baru atau menaikkan `occurrences` alert aktif dengan key yang sama.
- `acknowledge` / `resolve` memindahkan status; alert yang sudah resolved tidak berubah lagi.
- `subscribe` mengembalikan fungsi untuk berhenti berlangganan.
- `list` mengembalikan salinan alert terurut dari yang terbaru diperbarui.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
