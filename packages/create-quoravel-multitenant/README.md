# create-quoravel-multitenant

Membuat proyek Quoravel **multi-tenant**: satu instalasi melayani banyak tenant dengan isolasi data, resolusi tenant dari domain atau header, serta konfigurasi dan tema per tenant.

## Instalasi

```bash
npm install create-quoravel-multitenant@beta
```

## Contoh

```bash
npx create-quoravel-multitenant@beta my-multitenant
cd my-multitenant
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
