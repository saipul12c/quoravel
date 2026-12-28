# Local component descriptor — PR #31

This document defines the first safe local-component input accepted by the Quoravel CLI lifecycle commands.

## Supported commands

- `quora add <component-directory>`: validate and install a local component.
- `quora remove <component-id>`: remove a component using ownership and content-hash checks. Add `--dry-run` to preview the removal while holding the project lock, without changing files or registry.
- `quora list`: list installed component IDs, versions, and owned-file counts.
- `quora inspect [--json]`: inspect the ownership registry and file drift.
- `quora doctor`: return a non-zero exit code when modified/missing owned files or an active lifecycle lock is detected.

## Descriptor format

Place `quoravel.component.json` in the component directory:

```json
{
  "manifest": {
    "id": "example.widget",
    "name": "Example Widget",
    "version": "1.0.0",
    "kind": "module",
    "requires": [
      { "id": "example.base", "range": "^1.0.0" }
    ],
    "provides": ["widget.example"],
    "conflicts": [],
    "engines": {
      "node": ">=20",
      "quoravel": "^0.2.0"
    }
  },
  "files": [
    {
      "source": "src/widget.ts",
      "path": "src/widget.ts"
    }
  ]
}
```

- `manifest` follows the validated `ApplicationManifest` contract from `@quoravel/manifest`.
- `files` maps a source path inside the component directory to a destination path inside the target project.
- Both paths must be relative, normalized paths. Absolute paths, empty segments, traversal, and the internal registry path are rejected.
- Source files are read through the symlink-checking filesystem adapter. Target writes use the ownership-aware transactional lifecycle.
- Required dependencies must already be installed in the target project's ownership registry; optional missing dependencies produce warnings. Version ranges and Node/Quoravel engine constraints are checked.
- ID conflicts and declared capability conflicts are rejected. Optional `manifest.provides` capability IDs are persisted on each installed component in the backward-compatible registry v1 record; older records without `provides` remain valid.
- No package manager, shell, network installer, or arbitrary script is executed by `quora add`. The command installs the declared files only. External npm dependency installation and package-manager allowlisting are separate follow-up work.

## Safety guarantees and boundaries

- Component installation is performed while holding the project's exclusive lifecycle lock.
- File ownership and generated SHA-256 hashes are persisted in `.quoravel/components.json`.
- Uninstall removes only unchanged files whose selected component is the final owner. Shared or modified files are preserved.
- Existing project files that are not tracked as owned are never overwritten.
- A stale lifecycle lock is not automatically removed. Inspect it and verify no Quoravel lifecycle process is active before manual recovery.
- This is an initial local-directory composition interface, not yet a remote registry/package installer or full component update transaction.

- `quora list` and human-readable `quora inspect` display declared capabilities. `quora inspect --json` includes the same optional registry metadata for automation.


## Capability metadata contract

- `provides` is optional. If omitted, the registry remains backward-compatible and an update preserves the component's previously recorded capabilities.
- An explicit empty array (`provides: []`) clears the previously recorded capabilities during update.
- Capability IDs use lowercase namespace segments separated by dots or hyphens (for example `storage.driver`, `cache-local`). Duplicate, whitespace-containing, uppercase, and malformed IDs are rejected consistently by manifest and ownership-registry validation.
- `conflicts[].capability` uses the same identifier grammar. Update preflight excludes the component being updated from conflict checks; declared conflicts refer to other installed components.
- Capabilities are declarations, not proof that a package implements or exports the advertised runtime behavior.
