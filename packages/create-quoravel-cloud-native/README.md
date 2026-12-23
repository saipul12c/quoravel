# create-quoravel-cloud-native

Membuat proyek Quoravel **cloud-native**: siap container dan orkestrasi Kubernetes, dengan observabilitas, health check, konfigurasi 12-factor, dan deploy deklaratif lewat CI/CD.

## Instalasi

```bash
npm install create-quoravel-cloud-native@beta
```

## Contoh

```bash
npx create-quoravel-cloud-native@beta my-cloud-native
cd my-cloud-native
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
