# create-quoravel-deployment

Membuat proyek Quoravel **deployment**: konfigurasi container dan environment, pipeline build dan rilis, serta health check dan observability untuk produksi.

## Instalasi

```bash
npm install create-quoravel-deployment@beta
```

## Contoh

```bash
npx create-quoravel-deployment@beta my-deployment
cd my-deployment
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
