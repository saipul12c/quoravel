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

// Saat login, verifikasi dan siapkan hash pengganti bila kebijakan berubah.
const result = await hasher.verifyAndRehash(password, user.passwordHash);
if (!result.valid) throw new Error('Kredensial tidak valid');
if (result.replacement) {
  await users.updatePasswordHash(user.id, result.replacement);
}
const encrypted = new Encrypter(process.env.APP_KEY!);
const secret = encrypted.encrypt({ userId: 1 });
const data = encrypted.decrypt<{ userId: number }>(secret);
```

### Migrasi hash saat login

Gunakan `verifyAndRehash(password, storedHash)` pada alur autentikasi. Fungsi ini
memverifikasi password terlebih dahulu dan mengembalikan `replacement` hanya
jika hash lama tidak lagi sesuai kebijakan hasher saat ini. Aplikasi wajib
menyimpan hash pengganti setelah autentikasi berhasil; pustaka tidak mengakses
database secara langsung.

### Kebijakan produksi

Pasang paket native `argon2` secara eksplisit untuk memakai Argon2id. Scrypt
tersedia sebagai fallback kompatibilitas, tetapi aplikasi produksi sebaiknya
menetapkan dan mendokumentasikan kebijakan algoritma serta parameter yang
digunakan.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
