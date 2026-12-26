# @quoravel/ai-connectors

Kontrak dan lifecycle connector sumber data AI yang provider-agnostic. Paket ini menjadi titik integrasi bagi sumber dokumen, knowledge base, dan sistem eksternal tanpa mengunci Quoravel ke vendor atau SDK tertentu.

## Instalasi

```bash
pnpm add @quoravel/ai-connectors
```

## Contoh connector

```ts
import {
  createConnectorManager,
  createConnectorRegistry,
  type AIConnector,
} from '@quoravel/ai-connectors';

const knowledgeBase: AIConnector = {
  definition: {
    id: 'internal-kb',
    name: 'Internal Knowledge Base',
    version: '1.0.0',
    capabilities: ['documents', 'search'],
  },
  async connect(config, signal) {
    // Validasi konfigurasi dan siapkan koneksi di adapter milik aplikasi.
    // Jangan log credential dari config.
  },
  async disconnect() {
    // Lepaskan resource yang dimiliki adapter.
  },
  async health() {
    return { healthy: true };
  },
  async listDocuments({ cursor, limit, signal } = {}) {
    return {
      items: [{ id: 'guide-1', content: 'Panduan internal', source: 'knowledge-base' }],
    };
  },
  async getDocument(id) {
    return { id, content: 'Isi dokumen' };
  },
};

const registry = createConnectorRegistry().register(knowledgeBase);
const connectors = createConnectorManager(registry);

await connectors.connect('internal-kb', { endpoint: 'https://example.invalid' });
const page = await connectors.listDocuments('internal-kb', { limit: 50 });
const health = await connectors.health('internal-kb');
await connectors.disconnectAll();
```

## Kontrak utama

- `ConnectorRegistry`: registrasi, validasi metadata, discovery capability, dan unregister.
- `AIConnector`: lifecycle `connect`/`disconnect`, health check, serta operasi dokumen opsional.
- `ConnectorManager`: status lifecycle, operasi hanya saat connected, pagination, pembatalan melalui `AbortSignal`, dan disconnect-all.
- Capability yang tersedia: `documents`, `search`, dan `watch`. Capability mendeskripsikan dukungan adapter; implementasi operasi tambahan tetap menjadi tanggung jawab adapter.
- Kegagalan connect mengembalikan status ke disconnected. Kegagalan disconnect mempertahankan status connected agar dapat dicoba ulang.
- Operasi `disconnectAll` tetap mencoba seluruh connector dan melaporkan kegagalan secara agregat.

## Keamanan dan batas tanggung jawab

Paket ini tidak melakukan HTTP/network access, tidak menyimpan credential, tidak menjalankan shell command, dan tidak memuat SDK provider. Adapter harus memvalidasi konfigurasi, menjaga secret, membatasi akses data, menerapkan timeout/rate limit, dan menghormati `AbortSignal`. Gunakan izin minimum saat menghubungkan sumber eksternal.

Paket ini menyediakan kontrak dan lifecycle saja. Integrasi konkret untuk layanan tertentu ditambahkan sebagai adapter opsional terpisah setelah audit kompatibilitas dan kebutuhan dependency.

## Hubungan dengan paket lain

- `@quoravel/ai-rag` dapat mengonsumsi dokumen dari connector melalui `listDocuments`/`getDocument`.
- `@quoravel/embeddings` dan `@quoravel/ai-vector-stores` tetap menangani embedding dan retrieval; connector tidak menduplikasi keduanya.
- `@quoravel/extensions` tetap menjadi fondasi extension lifecycle umum.

## Lisensi

MIT
