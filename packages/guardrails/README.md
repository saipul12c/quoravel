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

- `Guardrail` cukup berupa `{ name, check }`; `check` boleh asinkron.
- `evaluate` mengumpulkan pelanggaran dan menerapkan `replacement` bila ada.
- `assert` melempar `GuardrailError` ketika konten diblokir.
- Guardrail bawaan: `maxLength`, `blockedTerms`, `piiRedaction`, dan `promptInjection`.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
