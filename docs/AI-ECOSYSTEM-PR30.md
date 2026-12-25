# PR #30 — AI Package Ecosystem

## Tujuan

Memperkuat ekosistem paket AI Quoravel agar kemampuan AI modular, dapat dipasang secara individual, dapat diaktifkan/dinonaktifkan dengan aman, dan dapat diintegrasikan tanpa mewajibkan provider cloud berbayar.

PR ini mengembangkan **paket dan integrasi ekosistem**. PR ini tidak membangun ulang QAE, native model engine, training pipeline, atau native inference engine.

## Batas resmi terhadap PR lain

| Area | Pemilik | Batas PR #30 |
| --- | --- | --- |
| QAE runtime, orchestrator, task execution, model router | PR #28 | Menggunakan kontrak yang dipublikasikan; tidak mengimplementasikan ulang runtime. |
| Native model, tokenizer, tensor, Transformer, training, checkpoint, inference | PR #28 | Tidak mengubah implementasi engine atau direktori agent-engine. |
| Adapter QAE pada ai-core | PR #28 | Tidak mengubah packages/ai-core/src/qae-provider.ts dan tesnya. |
| Fitur internal paket AI yang sudah ada | PR #30 | Area implementasi utama PR ini. |
| Paket AI baru, provider adapter opsional, package lifecycle | PR #30 | Area implementasi utama PR ini. |
| Audit runtime lintas paket pada PR #29 | PR #29 | Tidak mengubah atau mengambil alih scope PR #29. |

### Aturan file bersama

- Hindari perubahan pada packages/ai-core/src/index.ts, packages/ai-core/package.json, root package.json, pnpm-lock.yaml, dan CI global kecuali benar-benar diperlukan.
- Perubahan kontrak bersama harus sekecil mungkin, kompatibel, dan didokumentasikan sebelum implementasi bergantung padanya.
- Jangan mengubah file agent-engine, packages/ai-core/src/qae-provider.ts, atau tes adapter QAE yang dimiliki PR #28.
- Jangan melakukan perubahan pada branch atau PR lain.
- Jika integrasi membutuhkan kontrak QAE yang belum tersedia, gunakan adapter interface sementara yang terisolasi atau tunda integrasi; jangan menyalin implementasi QAE.

## Ruang lingkup

### 1. Hardening paket AI yang sudah ada

Paket sasaran, disesuaikan dengan inventaris repository aktual:

- @quoravel/ai-core: konsistensi kontrak umum, streaming, cancellation, tool-call schema, metadata penggunaan token, kemampuan provider, dan error normalization. Tidak mengambil alih adapter QAE milik PR #28.
- @quoravel/ai-memory: short-term/long-term memory, persistence adapter, pencarian, metadata, tagging, expiration, isolasi tenant/user/agent, import/export.
- @quoravel/embeddings: batch embedding, adapter provider, caching, metrik similarity, validasi dimensi, serta titik integrasi native setelah kontrak tersedia.
- @quoravel/ai-tools: discovery, schema, permission, timeout/cancellation, audit eksekusi, lifecycle, dan adapter tool eksternal.
- @quoravel/ai-workflows: DAG, branching, retry, checkpoint, resume, persistence, dan event-driven execution.
- @quoravel/ai-evaluation: dataset, benchmark, regression evaluation, quality scoring, perbandingan model, evaluasi tool calling, dan laporan.
- @quoravel/ai-prompts: versioning, template composition, variable validation, testing, registry, dan optimisasi yang dapat diaudit.
- @quoravel/guardrails: kebijakan input/output, deteksi data sensitif dan prompt injection, validasi output, serta konfigurasi kebijakan.
- @quoravel/semantic-cache: persistence, invalidation, kompatibilitas versi embedding, tenant isolation, threshold, dan statistik.
- @quoravel/ai-models: metadata registry, capability, pemetaan provider, versi, context window, discovery model lokal, dan metadata model native.

Paket yang belum ada tidak boleh diasumsikan sudah tersedia. Implementasi harus diawali inventarisasi struktur aktual agar tidak menduplikasi paket atau API yang telah ada.

### 2. Paket baru opsional

Calon paket yang akan ditambahkan bila belum tersedia dan sesuai pola workspace:

- @quoravel/ai-rag: ingestion dokumen, parsing, chunking, retrieval, reranking, dan pipeline RAG.
- @quoravel/ai-vector-stores: kontrak vector store dan adapter penyimpanan.
- @quoravel/ai-observability: tracing, metrics, logs, token usage, dan monitoring.
- @quoravel/ai-connectors: konektor sumber data dan layanan eksternal.
- @quoravel/ai-testing: mock model/provider/tool, fixture, dan helper integration testing.

Setiap paket harus independen, memiliki public API yang jelas, test, README, metadata package, serta deklarasi dependency yang tepat. Paket opsional tidak boleh menjadi dependency wajib bagi pengguna yang tidak memakainya.

### 3. Package lifecycle dan capability registry

Bangun fondasi pengelolaan modul runtime yang:

- Mendeklarasikan dependency wajib dan opsional.
- Memvalidasi versi dan kompatibilitas dependency.
- Menemukan capability paket.
- Mendaftarkan dan menginisialisasi paket.
- Menjalankan lifecycle hook boot/shutdown.
- Mengaktifkan dan melepas integrasi runtime dengan aman.
- Mendeteksi dependency conflict dan dependency yang hilang.
- Memvalidasi konfigurasi.
- Menangani paket opsional yang tidak terpasang secara graceful.
- Menyediakan status dan diagnostik lifecycle.

**Batas keamanan:** API runtime tidak boleh menjalankan arbitrary shell command atau diam-diam memasang dependency. Instalasi/penghapusan fisik tetap menjadi tanggung jawab package manager seperti pnpm; Quoravel mengelola registrasi, aktivasi, konfigurasi, dan pelepasan integrasi runtime.

Contoh konseptual (bukan kontrak final):

~~~ts
const ai = new QuoravelAI();

await ai.install("memory");
await ai.install("rag");
await ai.remove("rag");
~~~

Nama API final harus mengikuti konvensi repository dan hasil desain kontrak, bukan dipaksakan dari contoh ini.

### 4. Provider adapter opsional

Calon paket provider terpisah:

- @quoravel/provider-openai
- @quoravel/provider-anthropic
- @quoravel/provider-google
- @quoravel/provider-ollama
- @quoravel/provider-openai-compatible

Sebelum membuat paket, audit adapter/provider yang sudah ada. Jangan membuat duplikat. Provider harus menggunakan kontrak netral vendor, dapat dipasang terpisah, dan tidak membuat kredensial/API berbayar sebagai syarat penggunaan Quoravel.

## Tahapan implementasi

1. **Inventory dan boundary audit** — petakan paket, API publik, dependency graph, test, manifest, serta file yang sedang disentuh PR #28/#29.
2. **Package contracts dan lifecycle foundation** — definisikan metadata, dependency/capability, registry, lifecycle, error, dan validasi tanpa menjalankan shell.
3. **Hardening paket yang ada** — kerjakan paket berdasarkan dependency graph; setiap perubahan disertai regression tests.
4. **Paket baru** — implementasikan RAG/vector stores, observability, connectors, dan testing secara bertahap.
5. **Provider adapters** — tambahkan hanya adapter yang belum tersedia dan gunakan kontrak provider yang stabil.
6. **Integrasi dan compatibility** — uji kombinasi paket, optional dependency, isolasi tenant, serta integrasi QAE hanya melalui kontrak yang disepakati.
7. **Release readiness** — clean install, build, typecheck, lint, unit/integration tests, package integrity, starter smoke, dan dokumentasi.

Pekerjaan yang tidak bergantung pada kontrak baru PR #28 boleh berjalan paralel. Integrasi yang membutuhkan API baru QAE harus menunggu kontrak tersebut stabil.

## Definition of Done

- [ ] Inventory membuktikan tidak ada duplikasi paket atau public API.
- [ ] Setiap paket dapat dibangun dan diuji secara individual.
- [ ] Optional dependency benar-benar opsional.
- [ ] Dependency conflict dan versi tidak kompatibel terdeteksi dengan error yang jelas.
- [ ] Register/initialize/shutdown/remove tidak meninggalkan listener, resource, atau state bocor.
- [ ] Tidak ada arbitrary shell execution dari package lifecycle API.
- [ ] Provider eksternal dapat dilepas dan tidak menjadi dependency wajib.
- [ ] Tidak ada API cloud berbayar yang diwajibkan.
- [ ] Public API, README, dan contoh penggunaan sesuai implementasi aktual.
- [ ] Clean install, lint, typecheck, build, unit/integration tests, package integrity, dan starter smoke lulus.
- [ ] Tidak ada perubahan pada scope PR #28 atau PR #29.
- [ ] CI PR hijau; tidak ada merge atau publikasi npm tanpa persetujuan maintainer.

## Strategi Git

- Branch: feat/ai-package-ecosystem-pr-30
- Base: main
- Satu commit untuk satu milestone yang selesai; gabungkan implementasi, test, dan dokumentasi terkait.
- Hindari commit kosmetik dan perubahan lockfile yang tidak diperlukan.
- Jangan force-push, jangan merge, dan jangan publish paket tanpa persetujuan.
- Perbarui branch dari main secara aman bila diperlukan; jangan cherry-pick perubahan PR lain yang belum stabil.

## Di luar scope PR #30

- Implementasi QAE runtime/orchestrator/model router dan native agent execution.
- Tensor engine, autograd, neural network, tokenizer training, Transformer, checkpoint model, training, dan native inference.
- Adapter QAE khusus yang dimiliki PR #28.
- Audit umum runtime framework yang menjadi scope PR #29.
- Sistem instalasi dependency dengan menjalankan perintah shell dari API runtime.
