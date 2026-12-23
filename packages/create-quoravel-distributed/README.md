# create-quoravel-distributed

Membuat proyek Quoravel **distributed**: beberapa layanan terpisah berdasarkan domain yang berkomunikasi lewat antrean dan RPC, dengan pola konsistensi data seperti saga.

## Instalasi

```bash
npm install create-quoravel-distributed@beta
```

## Contoh

```bash
npx create-quoravel-distributed@beta my-distributed
cd my-distributed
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
