# @quoravel/core

Service container (IoC), lifecycle aplikasi, konfigurasi, pemuat `.env`, logger terstruktur, dan hierarki error inti.

## Instalasi

```bash
npm install @quoravel/core@beta
```

## Contoh

```ts
import { Application, ServiceProvider } from '@quoravel/core';

class AppServiceProvider extends ServiceProvider {
  override register() {
    this.app.singleton('clock', () => ({ now: () => new Date() }));
  }
}

const app = new Application(process.cwd());
app.loadEnvironment();
app.registerProvider(AppServiceProvider).boot();
const clock = app.resolve<{ now: () => Date }>('clock');
```

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
