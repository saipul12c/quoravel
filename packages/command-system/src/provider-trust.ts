import { createHash, verify as verifySignature } from 'node:crypto';
import type { CommandProvider } from './index.js';

export interface ProviderTrustKey {
  keyId: string;
  publicKeyPem: string;
  revoked?: boolean;
  notBefore?: string;
  notAfter?: string;
  allowedProviders?: readonly string[];
}

export interface ProviderSignature {
  algorithm: 'ed25519';
  keyId: string;
  signature: string;
  signedAt: string;
  expiresAt?: string;
}

export interface ProviderTrustPolicy {
  keys: readonly ProviderTrustKey[];
  /** Clock injection keeps verification deterministic in tests and controlled hosts. */
  now?: () => Date;
  /** Maximum accepted age for a signature; defaults to 365 days. */
  maxSignatureAgeMs?: number;
}

export type ProviderVerificationResult =
  | { ok: true; providerId: string; keyId: string; payloadDigest: string }
  | { ok: false; code: 'INVALID_PROVIDER' | 'UNKNOWN_KEY' | 'REVOKED_KEY' | 'KEY_NOT_YET_VALID' | 'KEY_EXPIRED' | 'PROVIDER_NOT_ALLOWED' | 'INVALID_SIGNATURE' | 'SIGNATURE_EXPIRED' | 'SIGNATURE_FROM_FUTURE' | 'SIGNATURE_TOO_OLD' | 'INVALID_TRUST_POLICY'; message: string };

function canonicalize(value: unknown): string {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return JSON.stringify(value) ?? 'null';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new TypeError('Provider metadata contains a non-finite number.');
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(',')}]`;
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record).sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalize(record[key])}`).join(',')}}`;
  }
  throw new TypeError('Provider metadata contains a non-JSON value.');
}

/** Stable bytes to sign: provider identity/version and manifests, never executable handlers. */
export function createProviderSignaturePayload(provider: CommandProvider): string {
  if (!provider || typeof provider.id !== 'string' || !provider.id.trim() ||
      typeof provider.version !== 'string' || !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(provider.version) ||
      !Array.isArray(provider.commands) || provider.commands.length === 0) {
    throw new TypeError('Provider metadata is invalid or empty.');
  }
  const commands = provider.commands.map(({ manifest }) => {
    if (!manifest || typeof manifest !== 'object') throw new TypeError('Provider command manifest is invalid.');
    return manifest;
  }).sort((left, right) => left.id.localeCompare(right.id));
  return canonicalize({ format: 'quoravel-provider-manifest-v1', provider: { id: provider.id, version: provider.version }, commands });
}

export type ProviderSignatureMetadata = Pick<ProviderSignature, 'algorithm' | 'keyId' | 'signedAt'> & Pick<ProviderSignature, 'expiresAt'>;

/** Domain-separated signing bytes bind manifest, key identity and signature validity timestamps. */
export function createProviderSignatureMessage(provider: CommandProvider, metadata: ProviderSignatureMetadata): string {
  if (!metadata || metadata.algorithm !== 'ed25519' || typeof metadata.keyId !== 'string' ||
      !metadata.keyId.trim() || typeof metadata.signedAt !== 'string' || !metadata.signedAt.trim() ||
      (metadata.expiresAt !== undefined && (typeof metadata.expiresAt !== 'string' || !metadata.expiresAt.trim()))) {
    throw new TypeError('Provider signature metadata is invalid.');
  }
  return canonicalize({
    format: 'quoravel-provider-signature-v1',
    manifest: createProviderSignaturePayload(provider),
    signature: {
      algorithm: metadata.algorithm,
      keyId: metadata.keyId,
      signedAt: metadata.signedAt,
      expiresAt: metadata.expiresAt ?? null,
    },
  });
}

/** Verify detached Ed25519 signatures against an explicit, host-managed trust allowlist. */
export function verifyProviderSignature(
  provider: CommandProvider,
  signature: ProviderSignature,
  policy: ProviderTrustPolicy,
): ProviderVerificationResult {
  const fail = (code: Exclude<ProviderVerificationResult, { ok: true }>['code'], message: string): ProviderVerificationResult => ({ ok: false, code, message });
  if (!policy || !Array.isArray(policy.keys) || !Number.isInteger(policy.maxSignatureAgeMs ?? 365 * 24 * 60 * 60 * 1000) ||
      (policy.maxSignatureAgeMs ?? 365 * 24 * 60 * 60 * 1000) < 1) {
    return fail('INVALID_TRUST_POLICY', 'Provider trust policy is invalid.');
  }
  let payload: string;
  try { payload = createProviderSignaturePayload(provider); }
  catch (error) { return fail('INVALID_PROVIDER', error instanceof Error ? error.message : String(error)); }
  if (!signature || signature.algorithm !== 'ed25519' || typeof signature.keyId !== 'string' || !signature.keyId.trim() ||
      typeof signature.signature !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(signature.signature) ||
      typeof signature.signedAt !== 'string' || !signature.signedAt.trim()) {
    return fail('INVALID_SIGNATURE', 'Provider signature envelope is invalid.');
  }
  if (policy.now !== undefined && typeof policy.now !== 'function') {
    return fail('INVALID_TRUST_POLICY', 'Provider trust clock must be a function.');
  }
  for (const candidate of policy.keys) {
    if (!candidate || typeof candidate !== 'object' || typeof candidate.keyId !== 'string' || !candidate.keyId.trim() ||
        typeof candidate.publicKeyPem !== 'string' || !candidate.publicKeyPem.trim() ||
        (candidate.revoked !== undefined && typeof candidate.revoked !== 'boolean') ||
        (candidate.allowedProviders !== undefined && (!Array.isArray(candidate.allowedProviders) ||
          candidate.allowedProviders.some((providerId: unknown) => typeof providerId !== 'string' || !providerId.trim()))) ||
        (candidate.notBefore !== undefined && (typeof candidate.notBefore !== 'string' || !candidate.notBefore.trim() || !Number.isFinite(Date.parse(candidate.notBefore)))) ||
        (candidate.notAfter !== undefined && (typeof candidate.notAfter !== 'string' || !candidate.notAfter.trim() || !Number.isFinite(Date.parse(candidate.notAfter))))) {
      return fail('INVALID_TRUST_POLICY', 'Trusted key metadata is invalid.');
    }
  }
  if (policy.keys.some((candidate, index) => policy.keys.findIndex((entry) => entry.keyId === candidate.keyId) !== index)) {
    return fail('INVALID_TRUST_POLICY', 'Provider trust key identifiers must be unique.');
  }
  if (policy.keys.some((candidate) => candidate.notBefore && candidate.notAfter && Date.parse(candidate.notBefore) > Date.parse(candidate.notAfter))) {
    return fail('INVALID_TRUST_POLICY', 'Trusted key validity window is inverted.');
  }
  const key = policy.keys.find((candidate) => candidate.keyId === signature.keyId);
  if (!key) return fail('UNKNOWN_KEY', 'Provider signing key is not trusted.');
  if (typeof key.publicKeyPem !== 'string' || !key.publicKeyPem.trim() || typeof key.keyId !== 'string' || !key.keyId.trim()) {
    return fail('INVALID_TRUST_POLICY', 'Trusted key metadata is invalid.');
  }
  if (key.revoked) return fail('REVOKED_KEY', 'Provider signing key has been revoked.');
  if (key.allowedProviders && !key.allowedProviders.includes(provider.id)) return fail('PROVIDER_NOT_ALLOWED', 'Signing key is not authorized for this provider.');
  let now: number;
  try {
    const clockValue = (policy.now ?? (() => new Date()))();
    now = clockValue instanceof Date ? clockValue.getTime() : Number.NaN;
  } catch {
    return fail('INVALID_TRUST_POLICY', 'Provider trust clock failed.');
  }
  const signedAt = Date.parse(signature.signedAt);
  if (!Number.isFinite(now) || !Number.isFinite(signedAt)) return fail('INVALID_SIGNATURE', 'Signature timestamps must be valid dates.');
  if (key.notBefore) {
    const notBefore = Date.parse(key.notBefore);
    if (!Number.isFinite(notBefore)) return fail('INVALID_TRUST_POLICY', 'Trusted key notBefore must be a valid date.');
    if (now < notBefore) return fail('KEY_NOT_YET_VALID', 'Provider signing key is not valid yet.');
  }
  if (key.notAfter) {
    const notAfter = Date.parse(key.notAfter);
    if (!Number.isFinite(notAfter)) return fail('INVALID_TRUST_POLICY', 'Trusted key notAfter must be a valid date.');
    if (now > notAfter) return fail('KEY_EXPIRED', 'Provider signing key has expired.');
  }
  if (signedAt > now + 5 * 60 * 1000) return fail('SIGNATURE_FROM_FUTURE', 'Provider signature timestamp is in the future.');
  if (signature.expiresAt !== undefined) {
    if (typeof signature.expiresAt !== 'string' || !signature.expiresAt.trim()) return fail('INVALID_SIGNATURE', 'Signature expiry must be a non-empty date.');
    const expiresAt = Date.parse(signature.expiresAt);
    if (!Number.isFinite(expiresAt) || now > expiresAt || expiresAt < signedAt) return fail('SIGNATURE_EXPIRED', 'Provider signature has expired or has an invalid expiry.');
  }
  if (now - signedAt > (policy.maxSignatureAgeMs ?? 365 * 24 * 60 * 60 * 1000)) return fail('SIGNATURE_TOO_OLD', 'Provider signature exceeds the maximum accepted age.');
  try {
    const decodedSignature = Buffer.from(signature.signature, 'base64');
    if (decodedSignature.length !== 64 || decodedSignature.toString('base64') !== signature.signature) {
      return fail('INVALID_SIGNATURE', 'Ed25519 signature must be canonical base64 encoding of 64 bytes.');
    }
    payload = createProviderSignatureMessage(provider, signature);
    const valid = verifySignature(null, Buffer.from(payload, 'utf8'), key.publicKeyPem, decodedSignature);
    if (!valid) return fail('INVALID_SIGNATURE', 'Provider signature does not match its manifest.');
  } catch {
    return fail('INVALID_SIGNATURE', 'Provider signature could not be verified with the configured public key.');
  }
  return { ok: true, providerId: provider.id, keyId: key.keyId, payloadDigest: createHash('sha256').update(payload).digest('hex') };
}
