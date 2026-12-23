---
"@quoravel/orm": patch
"@quoravel/security": patch
---

Isolate model database connections by model class and bound in-memory rate limiter state. Preserve existing CORS Vary headers and validate limiter/body-limit configuration.
