---
"@quoravel/orm": patch
---

Preserve PostgreSQL transaction errors, clean up nested savepoints, and discard pooled clients when rollback or advisory unlock fails.
