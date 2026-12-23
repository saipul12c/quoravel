# @quoravel/charts

Geometri chart untuk Quoravel: skala linear, tick yang rapi, serta pembangun path SVG untuk line, bar, dan pie chart. Paket ini hanya menghitung geometri; rendering diserahkan ke lapisan UI.

## Instalasi

```bash
npm install @quoravel/charts@beta
```

## Contoh

```ts
import {
  scaleLinear,
  niceTicks,
  buildLinePath,
  buildPieSlices,
  buildPieSlicePath,
} from '@quoravel/charts';

const y = scaleLinear([0, 100], [200, 0]);
y(50); // 100
y.invert(100); // 50

const ticks = niceTicks(0, 93, 4); // [0, 20, 40, 60, 80]

const line = buildLinePath([
  { x: 0, y: 180 },
  { x: 40, y: 120 },
  { x: 80, y: 140 },
]); // 'M 0 180 L 40 120 L 80 140'

const slices = buildPieSlices([
  { label: 'A', value: 60 },
  { label: 'B', value: 40 },
]);

const first = slices[0];
const path = first ? buildPieSlicePath({ x: 100, y: 100 }, 80, first) : '';
```

- `scaleLinear` memetakan domain data ke rentang pixel dan bisa dibalik dengan `invert`.
- `niceTicks` menghasilkan tick angka bulat untuk sumbu.
- `buildBarRects`, `buildPieSlices`, dan `buildPieSlicePath` menyiapkan bentuk siap-render.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
