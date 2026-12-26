# @quoravel/ai-tools

Definisi, discovery, dan eksekusi tool untuk function calling. Paket menyediakan validasi argumen, permission hook, timeout/cancellation, audit event, serta unregister tanpa dependency provider eksternal.

## Instalasi
```bash
npm install @quoravel/ai-tools@beta
```

## Contoh
```ts
import { createToolRegistry, defineTool } from '@quoravel/ai-tools';

const tools = createToolRegistry([
  defineTool({
    name: 'hitung',
    description: 'Menjumlahkan dua angka',
    parameters: {
      a: { type: 'number', description: 'Angka pertama', required: true },
      b: { type: 'number', description: 'Angka kedua', required: true },
    },
    permissions: ['calculator:run'],
    handler: ({ a, b }) => Number(a) + Number(b),
  }),
], {
  timeoutMs: 10_000,
  authorize: async (tool) => tool.permissions?.every((permission) => permission === 'calculator:run') ?? true,
  audit: (event) => console.info('tool execution', event),
});

const specs = tools.specs();
const controller = new AbortController();
const result = await tools.execute(
  { id: 'call-1', name: 'hitung', arguments: { a: 2, b: 3 } },
  { signal: controller.signal },
);
```

## Keamanan dan lifecycle

- authorize berjalan sebelum handler; false atau error akan menolak pemanggilan.
- permissions adalah metadata deklaratif. Aplikasi menerapkan kebijakan sebenarnya melalui authorize.
- Handler menerima argumen sebagai parameter pertama dan ToolExecutionContext sebagai parameter kedua. Gunakan context.signal agar pekerjaan berhenti saat dibatalkan atau timeout.
- Timeout default 30 detik; dapat diubah pada registry, definisi tool, atau pemanggilan. Nilai 0 menonaktifkan timeout.
- audit menerima hasil setiap percobaan. Kegagalan sink audit tidak mengubah hasil eksekusi.
- unregister(name) mencegah discovery dan pemanggilan baru. Pemanggilan yang sudah berjalan tidak dibatalkan.
- Registry tidak memasang package, menjalankan shell, atau mengelola kredensial provider.

API register, get, list, specs, execute, defineTool, dan createToolRegistry tetap tersedia. Handler lama dengan satu parameter tetap kompatibel.

## Lisensi
MIT
