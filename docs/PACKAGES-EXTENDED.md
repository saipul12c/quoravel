# Katalog Ekstensi Quoravel

**Versi:** `0.2.0-beta.3` (lockstep, disiapkan di repository)
**Status:** Seluruh paket masih beta dan belum dipublikasikan pada versi ini.

Dokumen ini mendata paket ekstensi baru. Tidak ada nama yang menduplikasi paket yang sudah ada:

- `@quoravel/contracts` sudah ada sehingga **tidak dibuat ulang** (item #4 pada daftar awal).
- Semua preset `create-quoravel-*` di bawah adalah nama baru; paket `create-quoravel`, `create-quoravel-frontend`, `create-quoravel-backend`, `create-quoravel-admin`, `create-quoravel-auth`, `create-quoravel-api`, `create-quoravel-saas`, `create-quoravel-ecommerce`, `create-quoravel-blog`, `create-quoravel-cli`, dan `create-quoravel-telwincss` sudah ada sebelumnya.

## 1. Paket framework tambahan (99)

Setiap paket berada di `packages/<nama>` dengan manifest lockstep, source TypeScript, README, dan CHANGELOG.

### Application architecture

| Paket | Fungsi |
| :--- | :--- |
| `@quoravel/application` | Application bootstrap dan lifecycle |
| `@quoravel/modules` | Registrasi modul aplikasi |
| `@quoravel/providers` | Service provider |
| `@quoravel/decorators` | Decorator utilities |
| `@quoravel/metadata` | Metadata management |
| `@quoravel/registry` | Registrasi komponen dan layanan |
| `@quoravel/extensions` | Sistem ekstensi |
| `@quoravel/manifest` | Manifest aplikasi |
| `@quoravel/context` | Application context dan request context |

### Database dan data management

| Paket | Fungsi |
| :--- | :--- |
| `@quoravel/migrations` | Database migrations |
| `@quoravel/seeder` | Database seeding |
| `@quoravel/query-builder` | Query builder |
| `@quoravel/transactions` | Transaction management |
| `@quoravel/database-pool` | Connection pooling |
| `@quoravel/database-replication` | Database replication |
| `@quoravel/database-introspection` | Inspeksi struktur database |
| `@quoravel/data-mapper` | Data mapping |
| `@quoravel/repository` | Repository pattern |
| `@quoravel/unit-of-work` | Unit of Work pattern |

### HTTP dan networking

| Paket | Fungsi |
| :--- | :--- |
| `@quoravel/request` | Request abstraction |
| `@quoravel/response` | Response abstraction |
| `@quoravel/cookies` | Cookie management |
| `@quoravel/session` | Session management |
| `@quoravel/compression` | HTTP compression |
| `@quoravel/rate-limit` | Rate limiting |
| `@quoravel/retry` | Retry policies |
| `@quoravel/circuit-breaker` | Circuit breaker |
| `@quoravel/load-balancer` | Load balancing |
| `@quoravel/proxy` | Proxy management |

### Authentication dan identitas lanjutan

Melengkapi `@quoravel/auth`, bukan menggantikannya.

| Paket | Fungsi |
| :--- | :--- |
| `@quoravel/oauth` | OAuth 2.0 |
| `@quoravel/oidc` | OpenID Connect |
| `@quoravel/sso` | Single Sign-On |
| `@quoravel/passkeys` | WebAuthn dan passkeys |
| `@quoravel/mfa` | Multi-factor authentication |
| `@quoravel/identity` | Identity management |
| `@quoravel/api-keys` | API key lifecycle |
| `@quoravel/token` | Token utilities |
| `@quoravel/audit-log` | Audit trail |
| `@quoravel/secrets` | Secret management |

### Frontend dan pengalaman pengguna

| Paket | Fungsi |
| :--- | :--- |
| `@quoravel/design-system` | Design system |
| `@quoravel/theme` | Theme management |
| `@quoravel/icons` | Icon system |
| `@quoravel/i18n` | Internationalization |
| `@quoravel/localization` | Locale dan regional formatting |
| `@quoravel/accessibility` | Accessibility utilities |
| `@quoravel/animation` | Animation utilities |
| `@quoravel/charts` | Chart components |
| `@quoravel/tables` | Data table components |
| `@quoravel/virtualization` | Virtual scrolling |

### File dan konten

| Paket | Fungsi |
| :--- | :--- |
| `@quoravel/filesystem` | Filesystem abstraction |
| `@quoravel/uploads` | File upload management |
| `@quoravel/downloads` | File download management |
| `@quoravel/image` | Image manipulation |
| `@quoravel/video` | Video processing utilities |
| `@quoravel/audio` | Audio processing utilities |
| `@quoravel/pdf` | PDF generation dan processing |
| `@quoravel/csv` | CSV processing |
| `@quoravel/documents` | Document processing |
| `@quoravel/content` | Content management abstraction |

### Developer experience

| Paket | Fungsi |
| :--- | :--- |
| `@quoravel/codegen` | Code generation |
| `@quoravel/scaffolding` | Component scaffolding |
| `@quoravel/schematics` | Project transformation |
| `@quoravel/compiler` | Compilation utilities |
| `@quoravel/transform` | Code transformation |
| `@quoravel/linter` | Framework-specific linting |
| `@quoravel/formatter` | Code formatting |
| `@quoravel/debugger` | Debugging utilities |
| `@quoravel/profiler` | Application profiling |
| `@quoravel/inspector` | Runtime inspection |

### Reliability dan observability

| Paket | Fungsi |
| :--- | :--- |
| `@quoravel/tracing` | Distributed tracing |
| `@quoravel/telemetry` | Telemetry collection |
| `@quoravel/health` | Health checks |
| `@quoravel/diagnostics` | Runtime diagnostics |
| `@quoravel/alerts` | Alert management |
| `@quoravel/error-tracking` | Error tracking |
| `@quoravel/incident` | Incident management |
| `@quoravel/resilience` | Resilience policies |
| `@quoravel/feature-flags` | Feature flag management |
| `@quoravel/experimentation` | A/B testing dan eksperimen |

### AI dan intelligent systems

| Paket | Fungsi |
| :--- | :--- |
| `@quoravel/ai-core` | AI provider abstraction |
| `@quoravel/ai-models` | Model registry |
| `@quoravel/ai-prompts` | Prompt management |
| `@quoravel/ai-tools` | AI tool calling |
| `@quoravel/ai-memory` | AI memory management |
| `@quoravel/ai-workflows` | AI workflow orchestration |
| `@quoravel/ai-evaluation` | Evaluasi AI |
| `@quoravel/embeddings` | Embedding generation abstraction |
| `@quoravel/semantic-cache` | Semantic caching |
| `@quoravel/guardrails` | AI safety guardrails |

### Enterprise dan advanced infrastructure

| Paket | Fungsi |
| :--- | :--- |
| `@quoravel/billing` | Billing infrastructure |
| `@quoravel/payments` | Payment provider abstraction |
| `@quoravel/subscriptions` | Subscription management |
| `@quoravel/quotas` | Resource quotas |
| `@quoravel/policy` | Policy engine |
| `@quoravel/compliance` | Compliance utilities |
| `@quoravel/encryption` | Encryption utilities |
| `@quoravel/backup` | Backup orchestration |
| `@quoravel/multiregion` | Multi-region infrastructure |
| `@quoravel/tenancy` | Tenant isolation infrastructure |

## 2. Preset `create-quoravel-*` (100)

Preset memakai mesin scaffold yang sama dengan `create-quoravel`: template full-stack disalin dari `create-quoravel`, lalu metadata preset ditulis ke `quoravel.preset.json` dan README aplikasi. Setiap preset menerima `--frontend` atau `--backend` untuk memilih stack (memakai template `create-quoravel-frontend`/`create-quoravel-backend` bila tersedia, atau starter `starters/frontend-app`/`starters/backend-app` di monorepo).

### Sistem aplikasi dan arsitektur

| Perintah | Fungsi |
| :--- | :--- |
| `create-quoravel-monolith` | Aplikasi monolithic |
| `create-quoravel-serverless` | Aplikasi serverless |
| `create-quoravel-edge` | Aplikasi edge computing |
| `create-quoravel-distributed` | Sistem distributed application |
| `create-quoravel-modular` | Aplikasi modular |
| `create-quoravel-plugin-platform` | Platform berbasis plugin |
| `create-quoravel-multitenant` | Aplikasi multi-tenant |
| `create-quoravel-headless` | Aplikasi headless |
| `create-quoravel-event-driven` | Aplikasi event-driven |
| `create-quoravel-cloud-native` | Aplikasi cloud-native |

### Website dan platform digital

| Perintah | Fungsi |
| :--- | :--- |
| `create-quoravel-portfolio` | Website portofolio |
| `create-quoravel-landing` | Landing page |
| `create-quoravel-documentation` | Website dokumentasi |
| `create-quoravel-knowledge-base` | Knowledge base |
| `create-quoravel-forum` | Forum komunitas |
| `create-quoravel-community` | Platform komunitas |
| `create-quoravel-membership` | Platform keanggotaan |
| `create-quoravel-marketplace` | Marketplace |
| `create-quoravel-directory` | Website direktori |
| `create-quoravel-news-portal` | Portal berita |

### Aplikasi bisnis dan produktivitas

| Perintah | Fungsi |
| :--- | :--- |
| `create-quoravel-crm` | Customer relationship management |
| `create-quoravel-erp` | Enterprise resource planning |
| `create-quoravel-hrm` | Human resource management |
| `create-quoravel-inventory` | Manajemen inventaris |
| `create-quoravel-pos` | Point of sale |
| `create-quoravel-booking` | Sistem pemesanan |
| `create-quoravel-invoicing` | Sistem faktur |
| `create-quoravel-project-management` | Manajemen proyek |
| `create-quoravel-task-management` | Manajemen tugas |
| `create-quoravel-workflow` | Otomasi alur kerja |

### Pendidikan dan pembelajaran

| Perintah | Fungsi |
| :--- | :--- |
| `create-quoravel-lms` | Learning management system |
| `create-quoravel-school` | Sistem informasi sekolah |
| `create-quoravel-university` | Platform universitas |
| `create-quoravel-elearning` | Platform pembelajaran online |
| `create-quoravel-examination` | Sistem ujian |
| `create-quoravel-quiz` | Aplikasi kuis |
| `create-quoravel-flashcards` | Pembelajaran flashcard |
| `create-quoravel-tutoring` | Platform bimbingan belajar |
| `create-quoravel-course-platform` | Platform kursus |
| `create-quoravel-research` | Platform penelitian |

### Komunikasi dan kolaborasi

| Perintah | Fungsi |
| :--- | :--- |
| `create-quoravel-chat` | Aplikasi percakapan |
| `create-quoravel-messaging` | Sistem pesan |
| `create-quoravel-video-conference` | Konferensi video |
| `create-quoravel-collaboration` | Kolaborasi tim |
| `create-quoravel-whiteboard` | Papan tulis digital |
| `create-quoravel-helpdesk` | Layanan bantuan |
| `create-quoravel-support-center` | Pusat dukungan |
| `create-quoravel-feedback` | Pengumpulan umpan balik |
| `create-quoravel-survey` | Aplikasi survei |
| `create-quoravel-polling` | Sistem polling |

### Data dan analitik

| Perintah | Fungsi |
| :--- | :--- |
| `create-quoravel-analytics` | Platform analitik |
| `create-quoravel-bi` | Business intelligence |
| `create-quoravel-reporting` | Sistem laporan |
| `create-quoravel-data-warehouse` | Data warehouse |
| `create-quoravel-data-pipeline` | Pipeline data |
| `create-quoravel-etl` | Extract, transform, load |
| `create-quoravel-dashboard-analytics` | Dashboard analitik |
| `create-quoravel-data-visualization` | Visualisasi data |
| `create-quoravel-search-engine` | Mesin pencarian |
| `create-quoravel-recommendation` | Sistem rekomendasi |

### Integrasi dan infrastruktur

| Perintah | Fungsi |
| :--- | :--- |
| `create-quoravel-webhook` | Platform webhook |
| `create-quoravel-integration-hub` | Pusat integrasi |
| `create-quoravel-api-gateway` | API gateway |
| `create-quoravel-message-broker` | Message broker |
| `create-quoravel-worker` | Background worker |
| `create-quoravel-cron` | Sistem cron jobs |
| `create-quoravel-file-processing` | Pemrosesan berkas |
| `create-quoravel-media-processing` | Pemrosesan media |
| `create-quoravel-automation` | Platform automasi |
| `create-quoravel-iot` | Internet of Things |

### Aplikasi khusus industri

| Perintah | Fungsi |
| :--- | :--- |
| `create-quoravel-healthcare` | Sistem layanan kesehatan |
| `create-quoravel-hospital` | Manajemen rumah sakit |
| `create-quoravel-clinic` | Sistem klinik |
| `create-quoravel-real-estate` | Platform properti |
| `create-quoravel-logistics` | Sistem logistik |
| `create-quoravel-transportation` | Sistem transportasi |
| `create-quoravel-hotel` | Manajemen hotel |
| `create-quoravel-restaurant` | Sistem restoran |
| `create-quoravel-travel` | Platform perjalanan |
| `create-quoravel-agriculture` | Sistem pertanian |

### Teknologi modern dan AI

| Perintah | Fungsi |
| :--- | :--- |
| `create-quoravel-ai` | Aplikasi berbasis AI |
| `create-quoravel-llm` | Integrasi large language model |
| `create-quoravel-ai-agent` | Platform AI agent |
| `create-quoravel-rag` | Retrieval augmented generation |
| `create-quoravel-vector-search` | Pencarian vektor |
| `create-quoravel-ml` | Machine learning |
| `create-quoravel-computer-vision` | Computer vision |
| `create-quoravel-document-ai` | Pemrosesan dokumen berbasis AI |
| `create-quoravel-voice` | Aplikasi berbasis suara |
| `create-quoravel-translation` | Platform penerjemahan |

### Pengembangan profesional dan deployment

| Perintah | Fungsi |
| :--- | :--- |
| `create-quoravel-pwa` | Progressive Web App |
| `create-quoravel-desktop` | Aplikasi desktop |
| `create-quoravel-browser-extension` | Ekstensi browser |
| `create-quoravel-embedded` | Aplikasi embedded |
| `create-quoravel-kiosk` | Aplikasi kiosk |
| `create-quoravel-multilingual` | Aplikasi multibahasa |
| `create-quoravel-accessibility` | Starter aksesibilitas |
| `create-quoravel-performance` | Starter optimasi performa |
| `create-quoravel-testing-platform` | Platform pengujian |
| `create-quoravel-deployment` | Starter deployment |

## Catatan integrasi

- Semua paket memakai versi lockstep `0.2.0-beta.3` dan diverifikasi `pnpm check:versions`.
- Preset bergantung pada `create-quoravel` (mesin scaffold + template), sehingga urutan publikasi menaruh `create-quoravel` lebih dulu.
- Paket framework hanya bergantung pada `@quoravel/contracts` dan/atau `@quoravel/core`, menjaga grafik dependensi tetap asiklik.
- Setelah menambah paket, jalankan `pnpm install` agar `pnpm-lock.yaml` dan symlink workspace diperbarui.
