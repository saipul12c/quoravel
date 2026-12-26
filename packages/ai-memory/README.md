# @quoravel/ai-memory

Memori percakapan modular untuk Quoravel dengan pencarian kata kunci, importance weighting, tag, expiration, isolasi tenant/user/agent, snapshot import/export, dan kontrak adapter persistence. Penyimpanan bawaan tetap in-memory dan tidak membutuhkan layanan eksternal.

## Instalasi

```bash
npm install @quoravel/ai-memory@beta
```

## Contoh

```ts
import { createMemory, exportMemory, importMemory } from '@quoravel/ai-memory';

const memory = createMemory(100);
memory.add({
  role: 'user',
  content: 'Saya sedang mengembangkan proyek Quoravel.',
  importance: 0.8,
  tags: ['project'],
  scope: { tenantId: 'tenant-1', userId: 'user-1', agentId: 'assistant' },
  ttlMs: 24 * 60 * 60 * 1000,
});

const relevant = memory.search('proyek Quoravel', {
  limit: 5,
  tags: ['project'],
  scope: { tenantId: 'tenant-1', userId: 'user-1' },
});

// Snapshot portable untuk backup atau migrasi.
const snapshot = exportMemory(memory);
const restored = importMemory(snapshot);
```

## Persistence adapter

Implementasikan `MemoryPersistenceAdapter` untuk menghubungkan database atau storage pilihan. Pulihkan data dengan `createMemoryFromPersistence(adapter)`. Operasi penyimpanan tetap eksplisit melalui adapter (`save`, `remove`, dan `clear`); paket tidak memilih database atau menjalankan perintah sistem secara diam-diam.

## Perilaku

- Scope yang diberikan pada pencarian harus cocok pada semua field scope yang ditentukan.
- Semua tag pada filter harus tersedia pada entri.
- Entri kedaluwarsa otomatis diabaikan dan dibersihkan ketika dibaca; gunakan `purgeExpired()` untuk pembersihan terjadwal.
- Metadata, tag, dan scope diklon saat masuk/keluar agar mutasi pemanggil tidak mengubah state internal.
- Snapshot memakai versi skema agar format yang tidak dikenal ditolak dengan jelas.
- Kapasitas terbatas; entri dengan importance terendah dikeluarkan lebih dahulu.

## Lisensi

MIT
