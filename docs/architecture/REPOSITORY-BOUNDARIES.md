# Quoravel Repository Boundaries

**Status:** Proposed ownership map  
**Related:** [Hybrid Repository Architecture](HYBRID-REPOSITORY-ARCHITECTURE.md)

This document describes intended ownership boundaries. A candidate repository is not considered created or extracted until a dedicated implementation PR and migration plan are approved.

## 1. Core repository: `saipul12c/quoravel`

**Owns**
- Quoravel framework source and public TypeScript packages.
- pnpm workspace, package build/test tooling, and current lockstep release configuration.
- Starters, scaffolders, CLI, generators, and framework developer experience.
- Core documentation, examples, integration fixtures, and ecosystem-level tests.
- Integration adapters that do not yet justify independent ownership.

**Does not automatically own**
- The internal implementation of a separately released Agent Engine, model-training system, or native inference runtime after an approved extraction.
- Independent repositories' release decisions, private CI, or internal implementation details.

## 2. First candidate: `quoravel-agent-engine`

The current `agent-engine/` directory is a Python QAE foundation in the core repository. It includes runtime entry points, model-related code, tests, benchmarks, and Python project metadata.

**Potential ownership after extraction**
- Python agent runtime and execution lifecycle.
- Agent-specific tools and orchestration primitives that belong to the Python runtime.
- Python tests, fixtures, benchmarks, packaging, and release automation.

**Must remain integrated through explicit interfaces**
- Framework-facing adapter and documented API/protocol.
- Authentication and authorization expectations.
- Tool invocation and event payload schemas.
- Compatibility tests against supported Quoravel core versions.

**Extraction blockers to resolve**
- Inventory imports and filesystem assumptions.
- Determine which model/tokenizer code belongs to the engine versus the future model repository.
- Define public Python API and transport boundary.
- Prove standalone installation, build, tests, and reproducible benchmarks.
- Define release/version compatibility and security ownership.

No file under `agent-engine/` is moved by this proposal.

## 3. Future candidate: `quoravel-models`

Potential responsibility:
- Quoravel-owned model definitions and configurations.
- Tokenizer implementation and versioned tokenizer assets.
- Training, fine-tuning, evaluation, and dataset tooling.
- Model artifact metadata, checksums, and provenance.

Large model weights and datasets should use an appropriate artifact/storage strategy rather than ordinary Git history. Licensing, dataset provenance, reproducibility, and model-card requirements must be defined before public release.

## 4. Future candidate: `quoravel-inference`

Potential responsibility:
- Native inference runtime and execution engine.
- Tensor/runtime abstractions and optimized kernels.
- Model loading and serving interfaces.
- Hardware-specific backends and performance benchmarks.

The interface must remain backend-neutral so Quoravel can support its own native runtime alongside optional local and cloud providers. A dependency on Ollama or any single external provider must not become mandatory.

## 5. Candidates that remain in the monorepo initially

| Area | Initial location | Revisit extraction when |
| --- | --- | --- |
| Provider integrations | `packages/*` or current integration paths | Separate maintainers, release cadence, and stable plugin API exist |
| SDKs | `packages/*` | SDKs need independent language-specific release cycles |
| Contracts | Existing `packages/contracts` plus documented schemas | Cross-language ownership and distribution needs justify a dedicated contract artifact |
| Documentation | `docs/*` | A separate docs site/repo provides a clear operational benefit |

## 6. Dependency direction

Preferred direction:

```text
Quoravel Platform / Core
        |
        +---- consumes versioned Agent Engine interface
        |
        +---- consumes versioned Inference interface
        |
        +---- consumes model/tokenizer artifacts and metadata

Agent Engine ---- uses documented model/inference interfaces
Inference ------ implements documented runtime interface
Models --------- publishes versioned artifacts and metadata
```

Avoid circular dependencies. Independent repositories must not import private source files from the core monorepo or from one another.

## 7. Boundary review checklist

Before extraction, record:
- [ ] Source-of-truth repository and maintainers.
- [ ] Public API and protocol specification.
- [ ] Dependency inventory and allowed dependency direction.
- [ ] Standalone build, test, lint, and security checks.
- [ ] Versioning and compatibility matrix.
- [ ] CI/CD, release, license, and contribution policies.
- [ ] History-preserving migration plan.
- [ ] Consumer migration and rollback plan.
