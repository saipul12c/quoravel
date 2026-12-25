# @quoravel/extensions

Sistem ekstensi runtime Quoravel untuk registrasi, aktivasi, capability discovery, dependency validation, dan lifecycle hooks. Paket ini **tidak** memasang dependency npm dan tidak menjalankan shell command; pemasangan fisik tetap dilakukan oleh pnpm/npm.

## Instalasi

```bash
pnpm add @quoravel/extensions
```

## Registrasi dan dependency

```ts
import { createExtensions } from '@quoravel/extensions';

const extensions = createExtensions();
extensions.install({ name: 'storage', capabilities: ['memory.store'] });
extensions.install({
  name: 'memory',
  dependsOn: ['storage'],
  optionalDependencies: ['metrics'],
  capabilities: ['conversation.memory'],
});

extensions.enable('storage');
extensions.enable('memory');

const memoryStores = extensions.findByCapability('memory.store');
const ordered = extensions.resolveEnabled();
```

- `dependsOn` wajib tersedia dan aktif sebelum extension diaktifkan.
- `optionalDependencies` dicatat untuk discovery/integrasi, tetapi tidak memblokir aktivasi bila tidak terpasang.
- `conflictsWith` mencegah dua extension yang tidak kompatibel aktif bersamaan.
- `capabilities` dapat dicari melalui `findByCapability()`.
- `resolveEnabled()` menghasilkan urutan dependency-first dan mendeteksi dependency yang hilang atau melingkar.

## Runtime lifecycle

```ts
import { createExtensions, createExtensionRuntime } from '@quoravel/extensions';

const extensions = createExtensions();
extensions.install({ name: 'storage' });
extensions.install({ name: 'memory', dependsOn: ['storage'] });

const runtime = createExtensionRuntime(extensions);
runtime.registerLifecycle('storage', {
  setup: async () => {
    await openStorage();
    return async () => closeStorage();
  },
});
runtime.registerLifecycle('memory', {
  setup: async () => initializeMemory(),
  shutdown: async () => flushMemory(),
});

await runtime.start('storage');
await runtime.start('memory');
await runtime.stopAll();
```

- `setup` berjalan satu kali dan boleh mengembalikan disposer.
- `shutdown` berjalan setelah disposer saat extension dihentikan.
- `startAll` mengikuti dependency order; `stopAll` berjalan terbalik.
- Kegagalan setup membatalkan status aktif; kegagalan cleanup mempertahankan status running agar kegagalan tidak disembunyikan.
- Extension yang masih berjalan tidak dapat di-uninstall.

## Batas keamanan

API ini hanya mengelola lifecycle di dalam proses. Ia tidak memanggil `child_process`, shell, package manager, atau melakukan instalasi/penghapusan dependency. Gunakan package manager secara eksplisit untuk mengubah dependency proyek.

## Lisensi

MIT
