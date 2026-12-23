# @quoravel/csv

Pemrosesan CSV untuk Quoravel: parsing dengan dukungan tanda kutip dan escape, konversi ke record berheader, serta serialisasi kembali ke teks CSV.

## Instalasi

```bash
npm install @quoravel/csv@beta
```

## Contoh

```ts
import { parseCsvRecords, stringifyCsvRecords } from '@quoravel/csv';

const records = parseCsvRecords('nama,kota\n"Andi, S.Kom",Bandung\nBudi,Jakarta');
// [{ nama: 'Andi, S.Kom', kota: 'Bandung' }, { nama: 'Budi', kota: 'Jakarta' }]

const csv = stringifyCsvRecords(records, ['nama', 'kota']);
console.log(csv);
```

- `parseCsv` mengembalikan baris mentah (`string[][]`) dan menerima `delimiter` kustom.
- `parseCsvRecords` memetakan baris pertama sebagai header menjadi `Record<string, string>`.
- `stringifyCsv` dan `stringifyCsvRecords` mengutip field yang berisi pemisah, kutip, atau baris baru.
- Baris baru `CRLF` maupun `LF` didukung saat parsing.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
