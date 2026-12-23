# create-quoravel-modular

Membuat proyek Quoravel **modular**: monolith modular dengan modul mandiri, batas kontrak yang jelas, dan dependensi antar modul yang terisolasi sehingga mudah dipecah menjadi layanan.

## Instalasi

```bash
npm install create-quoravel-modular@beta
```

## Contoh

```bash
npx create-quoravel-modular@beta my-modular
cd my-modular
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
