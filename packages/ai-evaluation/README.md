# @quoravel/ai-evaluation

Evaluasi keluaran AI untuk Quoravel: daftarkan metrik penilaian, jalankan kasus uji melalui callback model, lalu agregasikan hasilnya menjadi laporan dengan skor rata-rata dan jumlah kasus lulus.

## Instalasi

```bash
npm install @quoravel/ai-evaluation@beta
```

## Contoh

```ts
import { contains, createEvaluator } from '@quoravel/ai-evaluation';

const evaluator = createEvaluator([contains]).addMetric({
  name: 'panjang-wajar',
  score: (_expected, actual) => (actual.length <= 500 ? 1 : 0),
});

const report = await evaluator.evaluate(
  [{ id: 'salam', input: 'Sapa pengguna', expected: 'Halo' }],
  async () => 'Halo! Ada yang bisa dibantu?',
  { threshold: 0.8 },
);

console.log(report.passed, report.failed, report.averageScore);
for (const result of report.results) console.log(result.caseId, result.scores);
```

- Metrik bawaan: `exactMatch`, `tokenSimilarity` (Jaccard), dan `contains`.
- `addMetric` mendaftarkan metrik kustom dengan skor 0..1.
- Error pada runner dicatat per kasus tanpa menghentikan evaluasi.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
