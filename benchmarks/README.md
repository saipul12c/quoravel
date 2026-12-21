# Benchmarks

Skrip benchmark untuk anggaran PRD §5:

| Benchmark | Anggaran |
| :--- | :--- |
| Cold start `@quoravel/core` | < 50 ms |
| Pencocokan radix router | cepat & konsisten hingga ratusan rute |
| Query ORM (kompilasi SQL) | tanpa regresi berarti |
| Render SSR UI | proporsional dengan jumlah node |

Jalankan setelah membangun paket:

```bash
pnpm build
node benchmarks/run.mjs
```

Skrip mengimpor artefak `dist/` secara langsung sehingga tidak menambah dependensi workspace.
