# PR #30 — AI Package Ecosystem

## Tujuan
Memperkuat ekosistem paket AI Quoravel agar kemampuan AI modular, dapat digunakan individual, memiliki lifecycle runtime aman, dan dapat diintegrasikan tanpa mewajibkan provider cloud berbayar. PR ini tidak membangun ulang QAE, native model engine, training, atau native inference.

## Boundary
- PR #28 memiliki QAE runtime/orchestrator/router, native model engine, tokenizer, tensor/autograd, Transformer, training/checkpoint, inference, dan adapter QAE di ai-core.
- PR #30 mengembangkan fitur internal paket AI, paket opsional baru, package lifecycle/capability registry, provider adapter opsional, dan integrasi ekosistem.
- Jangan mengubah `agent-engine/**`, `packages/ai-core/src/qae-provider.ts`, atau tes adapter QAE.
- Instalasi/penghapusan fisik dependency tetap tanggung jawab pnpm. Runtime tidak menjalankan arbitrary shell command.
- Gunakan `@quoravel/extensions`, `@quoravel/modules`, dan `@quoravel/providers` yang telah tersedia; jangan menduplikasi fondasinya.

## Paket AI yang diaudit
Paket yang sudah ada: `ai-core`, `ai-memory`, `embeddings`, `ai-tools`, `ai-workflows`, `ai-evaluation`, `ai-prompts`, `guardrails`, `semantic-cache`, dan `ai-models`.

## Tahapan
1. Inventory dan boundary audit.
2. Package contracts dan lifecycle foundation.
3. Hardening paket yang ada: ai-core (tanpa adapter QAE), ai-memory, embeddings, ai-tools, ai-workflows, ai-evaluation, ai-prompts, guardrails, semantic-cache, ai-models.
4. Paket opsional baru bila audit membuktikan belum ada: ai-rag, ai-vector-stores, dan ai-connectors. Observability memakai telemetry/tracing yang sudah tersedia; testing memakai paket testing yang sudah tersedia.
5. Provider adapter modular: OpenAI-compatible sebagai jalur lintas vendor (OpenAI, DeepSeek, Qwen, Kimi, GLM, Grok, Mistral, MiniMax, OpenRouter, Groq, Together AI, Fireworks, Cerebras, dan local serving), adapter native Anthropic/Claude, Google Gemini, serta Ollama /api/chat. Katalog model tidak dibekukan di adapter; model baru dapat dikonfigurasi selama endpoint mendukung protokolnya. Connector data-source tetap dipisahkan dari adapter model provider.
6. Integrasi lintas paket dan compatibility.
7. Release readiness: clean install, lint, typecheck, build, unit/integration tests, package integrity, starter smoke.

## Implementasi yang ditambahkan
- `@quoravel/extensions`: optional dependency, conflict validation, capability discovery, dependency ordering, lifecycle hooks, rollback, dan uninstall safety.
- `@quoravel/ai-memory`: tags, TTL/expiration, scope isolation, persistence adapter contract, snapshot import/export.
- `@quoravel/ai-tools`: permission hook, timeout/cancellation, audit event, unregister.
- `@quoravel/ai-workflows`: dependency DAG, retry, timeout/cancellation, checkpoint/resume.
- `@quoravel/embeddings`: batch, deduplication, TTL/LRU cache, external cache adapter, cancellation, dan provider response validation.
- `@quoravel/ai-evaluation`: dataset/metric validation, bounded concurrency, retries, timeout/cancellation, deterministic reports.
- `@quoravel/ai-prompts`: typed variable contracts, safe nested placeholder resolution, dan prompt revision history.
- `@quoravel/guardrails`: validasi konfigurasi dan hasil custom guardrail, registry bernama unik, serta operasi remove/has/list dengan regression tests.
- `@quoravel/semantic-cache`: validasi opsi dan embedding, konsistensi dimensi vektor, TTL, validasi skor similarity, serta isolasi error callback eviksi.
- `@quoravel/ai-vector-stores`: kontrak penyimpanan vektor provider-agnostic dan implementasi in-memory dengan namespace, metadata filter, validasi batch, dan cosine similarity search.
- `@quoravel/ai-rag`: chunking dokumen, ingestion melalui embedding service, semantic retrieval, namespace/metadata filtering, dan context assembly tanpa mengikat model generatif.
- `@quoravel/ai-connectors`: kontrak sumber data provider-agnostic, capability registry, lifecycle manager, health check, pagination, cancellation, dan disconnect-all.
- `@quoravel/ai-models`: validasi metadata model/kapabilitas/harga, defensive copy registry, dan validasi estimasi biaya.
- `@quoravel/provider-openai-compatible`: adapter Fetch tanpa SDK wajib untuk Chat Completions/SSE, AbortSignal, dan endpoint cloud/local yang kompatibel.
- `@quoravel/provider-anthropic`: adapter native Messages API Claude, SSE, token usage, dan AbortSignal.
- `@quoravel/provider-google`: adapter native Gemini generateContent/streamGenerateContent, system instruction, SSE, dan AbortSignal.
- `@quoravel/provider-ollama`: adapter native Ollama /api/chat dengan NDJSON streaming untuk model lokal.
- Keempat adapter provider diuji melalui `ProviderRegistry` milik `@quoravel/ai-core`; konfigurasi daftar model tetap dinamis dan tidak mengunci katalog model.

## Definition of Done
- [x] Inventory memastikan tidak ada duplikasi paket/API sebelum penambahan vector store, RAG, dan data connector.
- [x] Seluruh paket implementasi memiliki tes lokal; inventory check memverifikasi keberadaan tes dan build workspace membangun seluruh paket.
- [x] Integrasi provider bersifat paket opsional terpisah; SDK vendor eksternal tidak diwajibkan. Dependency runtime hanya ditambahkan pada paket yang memang memerlukannya.
- [x] Dependency graph antar paket asiklik; pemeriksaan versi lockstep dan inventory ekosistem lulus.
- [x] Lifecycle diuji untuk rollback, disconnect/retry, cancellation, dan isolasi state; extension manifest menggunakan defensive copy.
- [x] Tidak ada arbitrary shell execution pada lifecycle runtime; instalasi fisik tetap menjadi tanggung jawab pnpm.
- [x] Provider eksternal opsional; tidak ada API cloud berbayar wajib.
- [x] Adapter lintas vendor tidak mengunci katalog model; Claude/Anthropic dan Gemini/Google memakai protokol khusus.
- [x] Model lokal melalui Ollama tidak mewajibkan API key cloud atau SDK eksternal.
- [x] Public API, README, contoh, dan changelog sesuai implementasi; seluruh paket melewati package integrity check.
- [x] Clean install, lint, typecheck, build, tests, package integrity, dan starter smoke lulus.
- [x] Tidak ada perubahan scope PR #28.
- [x] CI hijau; tidak ada merge atau publikasi npm tanpa persetujuan.

## Bukti validasi final
Commit `083de70caf97da801a5f2157a885f3bd3cef2b1a`:
- CI: 9/9 jobs sukses (Linux Node 20/22, Windows Node 22, build, coverage 82.65%, PostgreSQL integration, E2E Playwright + axe, package integrity, clean install/scaffold smoke).
- Staging smoke: production-mode deployment SQLite sukses.
- Pemeriksaan tambahan: dependency cycles, version lockstep, ecosystem inventory, serta module compatibility sukses.
- Scope diff: tidak ada perubahan pada `agent-engine/**`, `packages/ai-core/src/qae-provider.ts`, maupun tes adapter QAE.

Validasi tersebut berlaku untuk commit di atas. Jika dokumen ini diubah dalam commit berikutnya, CI dan staging akan dijalankan ulang pada commit dokumentasi final.

## Strategi Git
Branch `feat/ai-package-ecosystem-pr-30`, base `main`. Satu commit per milestone; gabungkan implementasi, tests, dan docs. Hindari commit kosmetik dan lockfile tidak perlu. Jangan force-push, merge, atau publish tanpa persetujuan.

## Di luar scope
QAE runtime/orchestrator/router, tensor/autograd, neural network, tokenizer training, Transformer, checkpoint model, training, native inference, dan adapter QAE khusus PR #28.
