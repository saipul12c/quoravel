# @quoravel/audio

Utilitas pemrosesan audio untuk Quoravel: konversi gain/decibel, normalisasi peak, pencampuran sinyal, dan encoder WAV PCM 16-bit minimal.

## Instalasi

```bash
npm install @quoravel/audio@beta
```

## Contoh

```ts
import { describeAudio, encodeWav, normalize } from '@quoravel/audio';

const samples = normalize(new Float32Array([0.1, -0.5, 0.25]));
console.log(describeAudio(samples, 48000)); // { sampleRate, channels, duration }

const wav = encodeWav(samples, 48000, 1);
// simpan `wav` dengan fs.writeFile, storage adapter, atau unggah sebagai respons HTTP
```

- `decibelsToGain` dan `gainToDecibels` mengonversi antara skala dB dan faktor gain.
- `peak` dan `normalize` membantu memeriksa serta meratakan level sinyal.
- `mix` melakukan crossfade dua sinyal dengan parameter `balance`.
- `encodeWav` menghasilkan berkas WAV 16-bit PCM dari `Float32Array`.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
