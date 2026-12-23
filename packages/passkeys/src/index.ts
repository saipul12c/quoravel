/**
 * @quoravel/passkeys
 *
 * WebAuthn/passkey building blocks: challenges, option builders and an
 * in-memory credential registry with signature counter checks.
 *
 * This package does not verify WebAuthn attestation or assertion signatures.
 */

export interface PasskeyUser {
  id: string;
  name: string;
  displayName: string;
}

export interface PasskeyRegistrationOptions {
  challenge: string;
  rp: { id: string; name: string };
  user: PasskeyUser;
  pubKeyCredParams: Array<{ type: 'public-key'; alg: number }>;
  timeout?: number;
}

export interface PasskeyAuthenticationOptions {
  challenge: string;
  rpId: string;
  timeout?: number;
  userVerification?: 'discouraged' | 'preferred' | 'required';
  allowCredentials?: Array<{ type: 'public-key'; id: string }>;
}

export interface StoredPasskey {
  id: string;
  userId: string;
  publicKey: string;
  signCount: number;
  createdAt: number;
  lastUsedAt: number | null;
}

function validateChallengeLength(byteLength: number): void {
  if (!Number.isInteger(byteLength) || byteLength < 16 || byteLength > 1024) {
    throw new RangeError('Panjang challenge harus berupa bilangan bulat antara 16 dan 1024 byte.');
  }
}

function validateTimeout(timeout: number | undefined): void {
  if (timeout !== undefined && (!Number.isFinite(timeout) || timeout <= 0)) {
    throw new RangeError('Timeout WebAuthn harus berupa angka positif.');
  }
}

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\\+/g, '-').replace(/\\//g, '_').replace(/=+$/, '');
}

/** Generates a random, base64url-encoded WebAuthn challenge. */
export function createChallenge(byteLength = 32): string {
  validateChallengeLength(byteLength);
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return base64UrlEncode(bytes);
}

export function buildRegistrationOptions(params: {
  rpId: string;
  rpName: string;
  user: PasskeyUser;
  challenge?: string;
  timeout?: number;
}): PasskeyRegistrationOptions {
  if (!params.rpId.trim() || !params.rpName.trim()) throw new Error('RP ID dan RP name wajib diisi.');
  if (!params.user.id || !params.user.name.trim() || !params.user.displayName.trim()) {
    throw new Error('Identitas pengguna passkey tidak lengkap.');
  }
  validateTimeout(params.timeout);
  const options: PasskeyRegistrationOptions = {
    challenge: params.challenge ?? createChallenge(),
    rp: { id: params.rpId, name: params.rpName },
    user: { ...params.user },
    pubKeyCredParams: [
      { type: 'public-key', alg: -7 },
      { type: 'public-key', alg: -257 },
    ],
  };
  if (params.timeout !== undefined) options.timeout = params.timeout;
  return options;
}

export function buildAuthenticationOptions(params: {
  rpId: string;
  challenge?: string;
  timeout?: number;
  userVerification?: PasskeyAuthenticationOptions['userVerification'];
  allowCredentialIds?: string[];
}): PasskeyAuthenticationOptions {
  if (!params.rpId.trim()) throw new Error('RP ID wajib diisi.');
  validateTimeout(params.timeout);
  if (params.allowCredentialIds?.some((id) => typeof id !== 'string' || !id.trim())) {
    throw new Error('Credential ID tidak boleh kosong.');
  }
  const options: PasskeyAuthenticationOptions = {
    challenge: params.challenge ?? createChallenge(),
    rpId: params.rpId,
  };
  if (params.timeout !== undefined) options.timeout = params.timeout;
  if (params.userVerification !== undefined) options.userVerification = params.userVerification;
  if (params.allowCredentialIds) {
    options.allowCredentials = params.allowCredentialIds.map((id) => ({ type: 'public-key' as const, id }));
  }
  return options;
}

function clonePasskey(passkey: StoredPasskey): StoredPasskey {
  return { ...passkey };
}

export class PasskeyRegistry {
  private readonly byId = new Map<string, StoredPasskey>();

  add(passkey: StoredPasskey): void {
    if (!passkey.id.trim() || !passkey.userId.trim() || !passkey.publicKey) {
      throw new Error('ID, userId, dan publicKey passkey wajib diisi.');
    }
    if (!Number.isSafeInteger(passkey.signCount) || passkey.signCount < 0) {
      throw new RangeError('Signature counter harus berupa bilangan bulat non-negatif.');
    }
    if (!Number.isFinite(passkey.createdAt) || (passkey.lastUsedAt !== null && !Number.isFinite(passkey.lastUsedAt))) {
      throw new RangeError('Timestamp passkey tidak valid.');
    }
    if (this.byId.has(passkey.id)) throw new Error(`Passkey "${passkey.id}" sudah terdaftar.`);
    this.byId.set(passkey.id, clonePasskey(passkey));
  }

  listForUser(userId: string): StoredPasskey[] {
    return [...this.byId.values()]
      .filter((passkey) => passkey.userId === userId)
      .map(clonePasskey);
  }

  /** Updates the signature counter; returns false when it did not increase. */
  touch(id: string, signCount: number, now = Date.now()): boolean {
    if (!Number.isSafeInteger(signCount) || signCount < 0 || !Number.isFinite(now)) {
      throw new RangeError('Signature counter atau timestamp tidak valid.');
    }
    const passkey = this.byId.get(id);
    if (!passkey || signCount <= passkey.signCount) return false;
    this.byId.set(id, { ...passkey, signCount, lastUsedAt: now });
    return true;
  }

  remove(id: string): boolean {
    return this.byId.delete(id);
  }
}
