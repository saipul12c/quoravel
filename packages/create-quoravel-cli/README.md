# create-quoravel-cli

Installer CLI Quoravel: menambahkan `@quoravel/cli` (perintah `quora`) ke proyek yang sudah ada tanpa menyalin template aplikasi.

## Instalasi

```bash
npm install create-quoravel-cli@beta
```

## Contoh

```bash
# di direktori proyek
npx create-quoravel-cli@beta

# atau untuk direktori lain + langsung install
npx create-quoravel-cli@beta ./my-project --install
```

Perintah ini:

1. Membuat/memperbarui `package.json` (dibuat minimal bila belum ada).
2. Menambahkan `@quoravel/cli` ke `devDependencies` sesuai versi rilis.
3. Menambahkan skrip `dev`, `build`, dan `migrate` bila belum ada.
4. Dengan `--install`, menjalankan `npm install` di direktori target.

Setelah selesai: `npx quora --help`.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
