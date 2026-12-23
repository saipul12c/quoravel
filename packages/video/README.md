# @quoravel/video

Utilitas pemrosesan video untuk Quoravel yang tidak membutuhkan decoder: parsing dan format timecode SMPTE, aritmetika frame, penskalaan dimensi genap, serta estimasi bitrate dan ukuran berkas.

## Instalasi

```bash
npm install @quoravel/video@beta
```

## Contoh

```ts
import { fitVideoSize, formatTimecode, parseTimecode, timecodeToSeconds } from '@quoravel/video';

const timecode = parseTimecode('01:02:03:12'); // HH:MM:SS:FF
if (timecode) console.log(timecodeToSeconds(timecode, 30));

console.log(formatTimecode(3723.4, 30)); // 01:02:03:12
console.log(fitVideoSize({ width: 1920, height: 1080 }, { width: 1280, height: 720 }));
```

- `parseTimecode` menerima `HH:MM:SS` atau `HH:MM:SS:FF`.
- `formatTimecode` dan `timecodeToSeconds` mengonversi antara detik dan timecode.
- `fitVideoSize` menjaga rasio aspek dan menghasilkan lebar/tinggi genap untuk encoder.
- `videoBitrateKbps` dan `estimateVideoBytes` membantu memperkirakan ukuran hasil encoding.
- `isPlayableType` memeriksa apakah MIME type termasuk video yang bisa diputar.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
