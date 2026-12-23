# create-quoravel-monolith

Membuat proyek Quoravel **monolithic**: satu aplikasi full-stack dengan frontend, backend, dan database dalam satu proses deploy. Cocok untuk tim kecil yang ingin struktur sederhana sebelum memecah layanan.

## Instalasi

```bash
npm install create-quoravel-monolith@beta
```

## Contoh

```bash
npx create-quoravel-monolith@beta my-monolith
cd my-monolith
npm install
npx quora migrate
npx quora dev
```

Preset ini adalah preset full-stack Quoravel. Metadata preset tersimpan di `quoravel.preset.json` pada proyek hasil scaffold.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
