# @quoravel/ai-workflows

Orkestrasi pipeline AI multi-langkah dengan dependency antar-step, retry, timeout, pembatalan, checkpoint, dan resume. Workflow berjalan lokal di proses aplikasi dan tidak mewajibkan provider AI tertentu.

## Instalasi

```bash
npm install @quoravel/ai-workflows@beta
```

## Contoh dependency dan retry

```ts
import { createWorkflow } from '@quoravel/ai-workflows';

const workflow = createWorkflow([
  {
    id: 'siapkan',
    run: (context) => context.set('prompt', 'Ringkas: ' + String(context.input)),
  },
  {
    id: 'panggil-model',
    dependsOn: ['siapkan'],
    retry: 2,
    timeoutMs: 15_000,
    run: async (context) => {
      context.set('jawaban', await panggilModel(context.require<string>('prompt'), context.signal));
    },
  },
]);

const controller = new AbortController();
const result = await workflow.run('Teks panjang...', { signal: controller.signal });
```

## Checkpoint dan resume

Implementasikan adapter penyimpanan sesuai database atau storage aplikasi:

```ts
const checkpoint = {
  load: async (runId) => database.get(runId),
  save: async (snapshot) => database.put(snapshot.runId, snapshot),
};

await workflow.run(input, {
  runId: 'job-123',
  checkpoint,
  resume: true,
});
```

Checkpoint versi 1 menyimpan input, snapshot konteks, step yang selesai, dan hasil step. Nilai konteks harus dapat diserialisasi oleh storage adapter yang dipilih. Gunakan penyimpanan transaksional/terproteksi bila workflow membawa data sensitif.

## API utama

- `Workflow.addStep()` mendaftarkan step; ID harus unik.
- `dependsOn` menyatakan dependency. Urutan eksekusi dihitung secara topologis; dependency hilang atau siklus akan ditolak.
- `when` melewati step jika menghasilkan `true`.
- `retry` adalah jumlah pengulangan setelah percobaan pertama.
- `timeoutMs` membatasi satu percobaan; nilai `0` menonaktifkan timeout.
- `context.signal` memberi handler sinyal pembatalan untuk step aktif.
- `onError: 'continue'` mencatat kegagalan dan melanjutkan step independen. Step yang dependensinya tidak berhasil akan dilewati.
- `WorkflowRunOptions.signal` membatalkan workflow; `onStepEvent` menerima event status.
- `WorkflowCheckpointAdapter` menyediakan `load` dan `save`; `resume: true` memuat checkpoint berdasarkan `runId`.
- `ContextBag` menyediakan `set`, `get`, `require`, `has`, dan `toObject`.

Handler lama yang hanya menerima satu parameter tetap kompatibel. Parameter `context.signal` bersifat tambahan.

## Lisensi

MIT
