# @quoravel/security

Proteksi CSRF, sesi (memory/database), cookie bertanda tangan, hashing password (Argon2id/scrypt), enkripsi AES-256-GCM, security headers, rate limit, dan auth guard.

## Instalasi

```bash
npm install @quoravel/security@beta
```

## Contoh

```ts
import { CsrfManager, Encrypter, PasswordHasher, SessionManager, MemorySessionStore } from '@quoravel/security';

const csrf = new CsrfManager();
const sessions = new SessionManager(new MemorySessionStore());
const hasher = new PasswordHasher();
const encrypted = new Encrypter(process.env.APP_KEY!);
const secret = encrypted.encrypt({ userId: 1 });
const data = encrypted.decrypt<{ userId: number }>(secret);
```

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
