# @quoravel/feature-flags

Manajemen feature flag untuk Quoravel: toggle boolean, nilai bertipe, dan rollout persentase yang deterministik per subject sehingga keputusan tetap konsisten antar pemanggilan.

## Instalasi

```bash
npm install @quoravel/feature-flags@beta
```

## Contoh

```ts
import { createFeatureFlags } from '@quoravel/feature-flags';

const flags = createFeatureFlags({
  onChange: (flag) => console.log(flag.key, flag.enabled),
});

flags.define({ key: 'new-checkout', enabled: true, rollout: 50 });
flags.define({ key: 'theme', enabled: true, value: 'dark' });

flags.isEnabled('new-checkout', { subject: 'user-42' }); // true untuk 50% subject
flags.value('theme', 'light'); // 'dark'

flags.disable('new-checkout');
flags.isEnabled('new-checkout'); // false
```

- `define` mendaftarkan flag; `enable` / `disable` mengubah toggle-nya.
- `rollout` (0-100) membatasi subject yang melihat flag, dihitung dari hash `key:subject`.
- `isEnabled` mengembalikan `false` untuk flag tak dikenal atau nonaktif.
- `value` mengembalikan nilai flag atau `fallback` bila nonaktif/di luar rollout.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
