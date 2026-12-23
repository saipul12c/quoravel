---
"@quoravel/orm": patch
"@quoravel/security": patch
"@quoravel/cli": patch
"create-quoravel": patch
---

Isolate model database connections by model class, bound security middleware state, enforce streaming request body limits, preserve CORS Vary headers, and upgrade legacy password hashes to Argon2id during successful starter logins. Correct the copied starter build command.
