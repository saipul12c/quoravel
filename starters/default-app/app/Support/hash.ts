import { PasswordHasher } from '@quoravel/security';

/**
 * Uses Argon2id automatically when the optional `argon2` module is installed
 * (declared as a dependency of this app), with a scrypt fallback otherwise.
 */
export const hasher = new PasswordHasher();
