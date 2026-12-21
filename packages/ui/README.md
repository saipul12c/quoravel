# @quoravel/ui

Engine UI reaktif fine-grained: `signal`, `computed`, `effect`, `batch`, komponen, kontrol alur `Show`/`For`, SSR, dan hydration.

## Instalasi

```bash
npm install @quoravel/ui@beta
```

## Contoh

```ts
import { defineComponent, h, signal, computed } from '@quoravel/ui';

const Counter = defineComponent({
  setup() {
    const count = signal(0);
    const double = computed(() => count.value * 2);
    return () => h('button', { onClick: () => count.value++ }, () => `${count.value} (${double.value})`);
  },
});
```

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
