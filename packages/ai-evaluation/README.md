# @quoravel/ai-evaluation

Evaluasi keluaran AI melalui dataset, metrik penilaian, eksekusi paralel terbatas, retry, timeout, dan pembatalan. Laporan tetap mengikuti urutan dataset meskipun kasus dijalankan paralel.

## Instalasi

```bash
npm install @quoravel/ai-evaluation@beta
```

## Contoh

```ts
import { contains, createEvaluator } from '@quoravel/ai-evaluation';

const evaluator = createEvaluator([contains]);
const report = await evaluator.evaluate(
  [{ id: 'salam', input: 'Sapa pengguna', expected: 'Halo' }],
  async (prompt, { signal } = {}) => {
    if (signal?.aborted) throw new Error('cancelled');
    return 'Halo! Ada yang bisa dibantu?';
  },
  { threshold: 0.8, concurrency: 4, retries: 1, timeoutMs: 10_000 },
);

console.log(report.passed, report.failed, report.averageScore);
```

## Dataset dan metrik

- Setiap kasus wajib memiliki `id` unik, `input`, dan `expected` berupa string.
- Metrik bawaan: `exactMatch`, `tokenSimilarity` (Jaccard), dan `contains`.
- `addMetric` mendaftarkan metrik kustom. Setiap skor wajib finite dan berada pada rentang 0..1.
- Error runner atau metrik dicatat per kasus; satu kasus gagal tidak menghentikan dataset.

## Eksekusi dan keselamatan

- `concurrency` membatasi jumlah kasus aktif (default 1).
- `retries` adalah jumlah pengulangan setelah percobaan pertama (default 0).
- `timeoutMs` membatasi satu percobaan; 0 menonaktifkan timeout.
- `signal` membatalkan kasus aktif dan mencegah kasus berikutnya dimulai.
- Runner menerima `EvalRunContext` sebagai parameter kedua, berisi `caseId` dan `AbortSignal`. Handler jaringan/model sebaiknya menghormati sinyal tersebut.
- `onCaseComplete` adalah observer; error observer tidak menggagalkan evaluasi.
- Laporan berisi skor, jumlah percobaan, durasi per kasus, status pembatalan, dan durasi total.

## Lisensi

MIT
