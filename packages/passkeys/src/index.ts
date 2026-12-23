/**
 * @quoravel/passkeys
 *
 * WebAuthn/passkey building blocks: challenges, option builders and an
 * in-memory credential registry with signature counter checks.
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

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Generates a random, base64url-encoded WebAuthn challenge. */
export function createChallenge(byteLength = 32): string {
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
  const options: PasskeyRegistrationOptions = {
    challenge: params.challenge ?? createChallenge(),
    rp: { id: params.rpId, name: params.rpName },
    user: params.user,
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

export class PasskeyRegistry {
  private readonly byId = new Map<string, StoredPasskey>();

  add(passkey: StoredPasskey): void {
    if (this.byId.has(passkey.id)) throw new Error(`Passkey "${passkey.id}" sudah terdaftar.`);
    this.byId.set(passkey.id, passkey);
  }

  listForUser(userId: string): StoredPasskey[] {
    return [...this.byId.values()].filter((passkey) => passkey.userId === userId);
  }

  /** Updates the signature counter; returns false when it did not increase. */
  touch(id: string, signCount: number, now = Date.now()): boolean {
    const passkey = this.byId.get(id);
    if (!passkey || signCount <= passkey.signCount) return false;
    this.byId.set(id, { ...passkey, signCount, lastUsedAt: now });
    return true;
  }

  remove(id: string): boolean {
    return this.byId.delete(id);
  }
}
