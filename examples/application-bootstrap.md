# Bootstrap aplikasi dan provider

Daftarkan provider sebelum server menerima request agar binding tersedia saat
lifecycle boot berlangsung.

```ts
import { Application } from '@quoravel/core';

const app = new Application();
app.register({
  register() {
    // Daftarkan dependency aplikasi di container.
  },
  boot() {
    // Jalankan integrasi setelah seluruh provider terdaftar.
  },
});
await app.boot();
```

Gunakan binding scoped untuk resource yang harus terisolasi per request.
Hindari menyimpan data request di singleton.
