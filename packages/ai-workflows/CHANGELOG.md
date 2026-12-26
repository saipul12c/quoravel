# Changelog

## Unreleased

- Menambahkan dependency antar-step dengan urutan topologis dan deteksi siklus/dependency hilang.
- Menambahkan retry, timeout per-attempt, AbortSignal, dan pembatalan workflow.
- Menambahkan checkpoint adapter, snapshot konteks, dan resume dari step yang sudah selesai.
- Menambahkan event status step serta regression tests untuk dependency, retry, timeout, cancellation, dan resume.

## 0.2.0-beta.3

- Rilis awal `@quoravel/ai-workflows`: orkestrasi step berurutan dengan konteks bersama, kondisi `when`, kebijakan `onError`, dan laporan hasil per step.
- Status: disiapkan di repository; belum dipublikasikan ke npm.
