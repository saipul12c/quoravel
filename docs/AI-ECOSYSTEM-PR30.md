# PR #30 — AI Package Ecosystem

## Tujuan
Memperkuat ekosistem paket AI Quoravel agar kemampuan AI modular, dapat dipasang secara individual, dapat diaktifkan/dinonaktifkan dengan aman, dan dapat diintegrasikan tanpa mewajibkan provider cloud berbayar.

PR ini mengembangkan paket dan integrasi ekosistem. PR ini tidak membangun ulang QAE, native model engine, training pipeline, atau native inference engine.

## Batas resmi terhadap PR lain
| Area | Pemilik | Batas PR #30 |
| --- | --- | --- |
| QAE runtime, orchestrator, task execution, model router | PR #28 | Menggunakan kontrak yang dipublikasikan; tidak mengimplementasikan ulang runtime. |
| Native model, tokenizer, tensor, Transformer, training, checkpoint, inference | PR #28 | Tidak mengubah implementasi engine atau direktori agent-engine. |
| Adapter QAE pada ai-core | PR #28 | Tidak mengubah packages/ai-core/src/qae-provider.ts dan tesnya. |
| Fitur internal paket AI yang sudah ada | PR #30 | Area implementasi utama PR ini. |
| Paket AI baru, provider adapter opsional, package lifecycle | PR #30 | Area implementasi utama PR ini. |

## Aturan file bersama
- Hindari perubahan pada packages/ai-core/src/index.ts, packages/ai-core/package.json, root package.json, pnpm-lock.yaml, dan CI global kecuali benar-benar diperlukan.
- Jangan mengubah file agent-engine, packages/ai-core/src/qae-provider.ts, atau tes adapter QAE yang dimiliki PR #28.
- Jangan melakukan perubahan pada branch atau PR lain.
- Jangan menjalankan arbitrary shell command dari package lifecycle API. Instalasi fisik dependency tetap menjadi tanggung jawab pnpm.

## Ruang lingkup
### 1. Hardening paket AI yang sudah ada
- @quoravel/ai-core: konsistensi kontrak umum, streaming, cancellation, tool-call schema, metadata token, kemampuan provider, dan error normalization. Adapter QAE tetap di luar scope.
- @quoravel/ai-memory: memory, persistence, pencarian, tagging, expiration, isolasi scope, import/export.
- @quoravel/embeddings: batch, adapter provider, cache, similarity, validasi dimensi.
- @quoravel/ai-tools: discovery, schema, permission, timeout/cancellation, audit eksekusi, lifecycle, adapter eksternal.
- @quoravel/ai-workflows: DAG, branching, retry, checkpoint, resume, persistence, event-driven execution.
- @quoravel/ai-evaluation: dataset, benchmark, regression, scoring, perbandingan model, laporan.
- @quoravel/ai-prompts: versioning, composition, validasi variabel, testing, registry.
- @quoravel/guardrails: kebijakan input/output, data sensitif, prompt injection, validasi output.
- @quoravel/semantic-cache: persistence, invalidation, kompatibilitas embedding, tenant isolation, threshold, statistik.
- @quoravel/ai-models: metadata registry, capability, provider mapping, versi, context window, discovery model lokal/native.

### 2. Paket baru opsional
- @quoravel/ai-rag
- @quoravel/ai-vector-stores
- @quoravel/ai-observability
- @quoravel/ai-connectors
- @quoravel/ai-testing

Setiap paket harus independen, memiliki public API, test, README, metadata package, dan dependency yang tepat. Tidak boleh menjadi dependency wajib bagi pengguna yang tidak memakainya.

### 3. Package lifecycle dan capability registry
Mendeklarasikan dependency wajib/opsional, validasi versi, capability discovery, register/init/shutdown/remove, deteksi conflict, konfigurasi, diagnostik, serta graceful handling untuk optional package. Runtime tidak memasang dependency atau menjalankan shell.

### 4. Provider adapter opsional
Audit sebelum menambah provider OpenAI, Anthropic, Google, Ollama, dan OpenAI-compatible. Tidak ada API cloud berbayar sebagai syarat penggunaan.

## Tahapan implementasi
1. Inventory dan boundary audit.
2. Package contracts dan lifecycle foundation.
3. Hardening paket yang ada berdasarkan dependency graph.
4. Paket baru.
5. Provider adapters.
6. Integrasi dan compatibility.
7. Release readiness: clean install, build, typecheck, lint, tests, package integrity, starter smoke.

## Definition of Done
- [ ] Inventory membuktikan tidak ada duplikasi paket/API.
- [ ] Setiap paket dapat dibangun dan diuji individual.
- [ ] Optional dependency benar-benar opsional.
- [ ] Dependency conflict/versi tidak kompatibel terdeteksi.
- [ ] Lifecycle tidak meninggalkan resource bocor.
- [ ] Tidak ada arbitrary shell execution.
- [ ] Provider eksternal opsional; tidak ada API cloud berbayar wajib.
- [ ] Public API, README, contoh sesuai implementasi.
- [ ] Clean install, lint, typecheck, build, tests, package integrity, starter smoke lulus.
- [ ] Tidak ada perubahan scope PR #28.
- [ ] CI hijau; tidak ada merge atau publikasi npm tanpa persetujuan.

## Strategi Git
- Branch: feat/ai-package-ecosystem-pr-30; base: main.
- Satu commit per milestone; gabungkan implementasi, test, dan dokumentasi.
- Hindari commit kosmetik/lockfile tidak perlu.
- Jangan force-push, merge, atau publish tanpa persetujuan.

## Di luar scope
QAE runtime/orchestrator/router, tensor/autograd, neural network, tokenizer training, Transformer, checkpoint, training, native inference, dan adapter QAE khusus PR #28.
