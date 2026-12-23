# @quoravel/kernel

Pengelola lifecycle aplikasi Quoravel: memuat environment, mendaftarkan service provider, menjalankan `boot()`, dan menyediakan fase `terminate()` yang bersih. Setiap fase memancarkan hook melalui `@quoravel/hooks`.

## Instalasi

```bash
npm install @quoravel/kernel@beta
```

## Contoh

```ts
import { Kernel } from '@quoravel/kernel';
import { ServiceProvider } from '@quoravel/core';

class AppServiceProvider extends ServiceProvider {
  override register() {
    this.app.singleton('clock', () => ({ now: () => new Date() }));
  }
}

const kernel = new Kernel({ providers: [AppServiceProvider] });

kernel.hooks.addAction('app.booted', () => console.log('siap'));

await kernel.bootstrap();
// ... jalankan server ...
await kernel.terminate();
```

## Fase lifecycle

`idle → registering → booting → running → terminating → terminated`

| Hook | Kapan |
| :--- | :--- |
| `app.registering` | Sebelum provider didaftarkan. |
| `app.booting` | Sebelum `app.boot()`. |
| `app.booted` | Setelah seluruh provider di-boot. |
| `app.terminating` | Awal penghentian; menerima `{ app, reason }`. |
| `app.terminated` | Setelah container scoped di-dispose. |

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
