# @quoravel/config

Pemuatan konfigurasi aplikasi: deep merge berlapis, akses dot-path, helper env, dan jembatan ke `ConfigRepository` milik `@quoravel/core`.

## Instalasi

```bash
npm install @quoravel/config@beta
```

## Contoh

```ts
import { ConfigLoader, defineConfig, mergeConfig } from '@quoravel/config';

const defaults = defineConfig({ app: { name: 'Demo', debug: false } });
const local = defineConfig({ app: { debug: true } });

const merged = mergeConfig(defaults, local);
// { app: { name: 'Demo', debug: true } }

const config = new ConfigLoader(defaults).load(local);
config.set('database.connections.sqlite.url', 'file:database.sqlite');
config.get('app.debug'); // true
```

Urutan sumber dari prioritas terendah ke tertinggi mengikuti `docs/ARCHITECTURE.md` §7.3.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
