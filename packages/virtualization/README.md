# @quoravel/virtualization

Perhitungan window untuk virtual scrolling di Quoravel. Paket ini murni matematika: berikan jumlah item, ukuran, dan posisi scroll, lalu ia mengembalikan potongan item yang perlu dirender.

## Instalasi

```bash
npm install @quoravel/virtualization@beta
```

## Contoh

```ts
import { computeVirtualWindow, Virtualizer } from '@quoravel/virtualization';

const view = computeVirtualWindow({
  itemCount: 1000,
  itemSize: 32,
  viewportSize: 320,
  overscan: 2,
  scrollOffset: 1600,
});

view.startIndex; // 48
view.endIndex; // 62
view.totalSize; // 32000
view.items.map((item) => item.index);

const list = new Virtualizer({ itemCount: 1000, itemSize: 32, viewportSize: 320 });
list.scrollTo(3200);
list.window.startIndex; // 98
```

- `itemSize` boleh angka tetap atau fungsi `(index) => number` untuk tinggi bervariasi.
- `overscan` menambah item di luar viewport agar scroll terasa mulus.
- `offset` pada hasil sudah dijepit ke rentang konten yang valid.
- `Virtualizer` membungkus perhitungan dan menyimpan posisi scroll terakhir.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
