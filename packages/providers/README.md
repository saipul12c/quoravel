# @quoravel/providers

Siklus hidup service provider Quoravel: fase `register` untuk mengikat layanan ke container, lalu fase `boot` untuk efek samping. Provider dijalankan berurutan berdasarkan prioritas dan hanya sekali per fase.

## Instalasi

```bash
npm install @quoravel/providers@beta
```

## Contoh

```ts
import { createProviders } from '@quoravel/providers';
import type { ProviderContainer } from '@quoravel/providers';

const bindings = new Map<string, unknown>();
const container: ProviderContainer = {
  bind: (key, value) => void bindings.set(key, value),
  resolve: <T>(key: string) => bindings.get(key) as T | undefined,
};

const providers = createProviders(container);

providers.add({
  name: 'config',
  priority: 5,
  register: (c) => c.bind('config', { debug: true }),
  boot: () => console.log('config siap'),
});

await providers.registerAll();
await providers.bootAll();
```

- `registerAll` menjalankan semua hook `register` non-deferred.
- `bootAll` memastikan registrasi selesai sebelum menjalankan hook `boot`.
- Provider dengan `deferred: true` hanya berjalan lewat `boot(name)`.
- Prioritas lebih kecil dijalankan lebih dulu; `status` dan `list` melaporkan fase tiap provider.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
