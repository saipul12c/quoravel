# @quoravel/guardrails

Guardrail keamanan AI untuk Quoravel: pemeriksaan yang dapat dikomposisikan untuk input dan output, mulai dari batas panjang, istilah terlarang, deteksi/redaksi PII, hingga heuristik prompt injection.

## Instalasi

```bash
npm install @quoravel/guardrails@beta
```

## Contoh

```ts
import { blockedTerms, createGuardrails, maxLength, piiRedaction } from '@quoravel/guardrails';

const guardrails = createGuardrails([
  maxLength(2_000),
  blockedTerms(['rahasia']),
  piiRedaction({ redact: true }),
]);

const verdict = await guardrails.evaluate('Hubungi saya di sari@example.com');
console.log(verdict.allowed, verdict.text); // true, "Hubungi saya di [email]"

const aman = await guardrails.assert('Halo!');
```

## API dan perilaku

- `Guardrail` berupa `{ name, check }`; `check` boleh asinkron.
- `evaluate` menjalankan guardrail berurutan. Replacement dari satu guardrail menjadi input guardrail berikutnya.
- `assert` mengembalikan teks (termasuk hasil redaksi) atau melempar `GuardrailError` jika ada pelanggaran.
- Nama guardrail harus unik dalam satu pipeline. Gunakan `has`, `list`, dan `remove` untuk mengelola registry.
- Hasil custom guardrail divalidasi; hasil yang malformed ditolak dengan `TypeError` agar tidak dianggap lolos.
- `maxLength` menerima batas finite non-negatif. `blockedTerms` mengabaikan entri kosong dan menggandakan istilah.
- Deteksi PII dan prompt injection bersifat heuristik, bukan jaminan deteksi menyeluruh. Sesuaikan aturan dengan konteks aplikasi dan jangan mengandalkan guardrail sebagai satu-satunya kontrol keamanan.

Guardrail bawaan: `maxLength`, `blockedTerms`, `piiRedaction`, dan `promptInjection`.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
