# Laporan Benchmark — Baseline historis `0.1.0-beta.1`

> Angka di bawah adalah hasil pengukuran baseline awal, bukan klaim benchmark baru untuk `0.2.0-beta.1`. Jalankan ulang benchmark pada perangkat dan commit target sebelum membandingkan atau membuat klaim performa versi terbaru.

Dijalankan dengan `node benchmarks/run.mjs` setelah `pnpm build`.

**Lingkungan pengukuran:** Windows 11 (10.0.26300), Node.js v22.19.0, Intel Celeron N4020 @ 1.10 GHz (2 core), RAM 4 GB. Angka absolut bervariasi antar mesin; gunakan untuk membandingkan regresi antar perubahan.

| Benchmark | Iterasi | Hasil | Per operasi | Anggaran PRD |
| :--- | ---: | ---: | ---: | :--- |
| Cold start `@quoravel/core` (`new Application` + 1 binding) | 20.000 | 81.6 ms | **4.08 µs** | < 50 ms ✅ |
| Pencocokan radix router (300 rute, param + detail) | 200.000 | 1.200 ms | **6.00 µs** | konsisten hingga ratusan rute ✅ |
| Kompilasi SQL ORM (select + where + order + limit) | 200.000 | 841 ms | **4.21 µs** | tanpa regresi berarti ✅ |
| Render SSR UI (1000 item `For`) | 2.000 | 2.272 ms | **1.136 ms** (~1,1 µs/item) | proporsional dengan jumlah node ✅ |

## Ukuran Bundel Klien

| Metrik | Hasil | Anggaran |
| :--- | ---: | :--- |
| `@quoravor/ui` dalam bundel klien starter (gzip) | **7.03 KB** | ≤ 12 KB ✅ |

Diukur otomatis oleh `quora build` (metafile esbuild + `zlib.gzipSync`); build gagal bila anggaran terlampaui.

## Catatan

- Cold start jauh di bawah anggaran; mesin 2-core sudah cukup.
- Router tetap sub-10 µs bahkan dengan 300 rute berparameter.
- Semua query ORM dikompilasi ke SQL berparameter; biaya kompilasi kecil dibanding round-trip I/O database.
- SSR linear terhadap jumlah node; streaming SSR masih di luar cakupan beta (OQ-02).
