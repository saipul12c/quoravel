---
"@quoravel/cache": patch
---

Coalesce concurrent remember() calls per key and prevent in-flight fills from repopulating explicitly deleted cache entries.
