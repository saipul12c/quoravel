# @quoravel/animation

Utilitas animasi untuk Quoravel: kurva easing, interpolasi, sampling keyframe, solver spring, dan generator CSS `@keyframes`. Framework-agnostic dan aman diimpor di server.

## Instalasi

```bash
npm install @quoravel/animation@beta
```

## Contoh

```ts
import { easings, sampleKeyframes, Spring, cssKeyframes } from '@quoravel/animation';

const progress = easings.easeOutCubic(0.5);

const value = sampleKeyframes(
  [
    { offset: 0, value: 0 },
    { offset: 0.5, value: 120, easing: easings.easeInOutCubic },
    { offset: 1, value: 100 },
  ],
  0.75,
);

const spring = new Spring(0, 100, { stiffness: 170, damping: 20 });
let state = spring.step(1 / 60);
state = spring.step(1 / 60);
console.log(state.value, state.settled);

const keyframes = cssKeyframes('fade-in', [
  { offset: 0, declarations: { opacity: 0, transform: 'translateY(4px)' } },
  { offset: 1, declarations: { opacity: 1, transform: 'translateY(0)' } },
]);
```

- `easings` menyediakan kurva siap pakai atau Anda bisa mengirim fungsi sendiri.
- `sampleKeyframes` menginterpolasi nilai pada posisi 0-1.
- `Spring.step` menerima durasi detik dan mengembalikan `{ value, velocity, settled }`.
- `cssKeyframes` menghasilkan teks `@keyframes` yang bisa langsung disuntikkan ke stylesheet.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
