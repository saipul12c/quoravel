# create-quoravel-serverless

Membuat proyek Quoravel **serverless**: handler tanpa state yang siap dideploy ke function runtime, terhubung ke API gateway dan antrean peristiwa, dengan skala otomatis mengikuti permintaan.

## Instalasi

```bash
npm install create-quoravel-serverless@beta
```

## Contoh

```bash
npx create-quoravel-serverless@beta my-serverless
cd my-serverless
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
