# @quoravel/cli

Perkakas baris perintah `quora`: scaffold proyek baru, dev server dengan reload, build produksi dengan gerbang ukuran bundel, dan migrasi database.

## Instalasi

```bash
npm install @quoravel/cli@beta
```

## Contoh

```ts
npx quora new my-app
cd my-app
npx quora migrate
npx quora dev
npx quora build
```

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT

## Universal Command System (UCS)

Perintah penemuan:
```bash
quora command:list
quora command:info build
quora command:validate new --input '{"name":"demo"}'
quora command:plan migrate:rollback
quora command:run new --input '{"name":"demo"}'
quora migrate:rollback --approve
```

Daftar hanya menampilkan handler yang benar-benar terdaftar. Domain seperti cloud, payment, health, browser automation, AI training, dan hardware tidak otomatis tersedia; pasang provider yang sesuai. Semua pemanggilan melalui UCS mengikuti policy executor. Perintah berisiko membutuhkan approval eksplisit.

## Shell completion

Cetak skrip completion sesuai shell:
```bash
quora completion bash
quora completion zsh
quora completion fish
```
Nama command disediakan saat runtime melalui `quora command:list --names`, sehingga completion tidak menampilkan command provider yang belum terdaftar. Muat output skrip sesuai mekanisme startup shell masing-masing.
