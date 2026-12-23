/**
 * @quoravel/oidc
 *
 * OpenID Connect helpers: discovery documents, ID token decoding and
 * claim validation. Signature verification belongs to a JWT layer.
 */

export interface OidcDiscovery {
  issuer: string;
  authorizationEndpoint: string;
  tokenEndpoint: string;
  jwksUri: string;
  userinfoEndpoint?: string;
  scopesSupported?: string[];
}

export interface IdTokenClaims {
  iss: string;
  sub: string;
  aud: string | string[];
  exp: number;
  iat: number;
  nonce?: string;
  email?: string;
  name?: string;
  [claim: string]: unknown;
}

export interface ClaimValidationOptions {
  issuer?: string;
  audience?: string;
  nonce?: string;
  clockSkewSeconds?: number;
  now?: number;
}

export interface ClaimValidationResult {
  valid: boolean;
  errors: string[];
}

function readString(source: Record<string, unknown>, key: string): string | null {
  const value = source[key];
  return typeof value === 'string' ? value : null;
}

function base64UrlDecode(value: string): Uint8Array {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(normalized + '='.repeat((4 - (normalized.length % 4)) % 4));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

function decodeJsonSegment(segment: string): Record<string, unknown> {
  const parsed: unknown = JSON.parse(new TextDecoder().decode(base64UrlDecode(segment)));
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('Segmen token bukan objek JSON.');
  }
  return parsed as Record<string, unknown>;
}

/** Parses an OIDC discovery document into camelCase fields. */
export function parseDiscovery(document: Record<string, unknown>): OidcDiscovery {
  const issuer = readString(document, 'issuer');
  const authorizationEndpoint = readString(document, 'authorization_endpoint');
  const tokenEndpoint = readString(document, 'token_endpoint');
  const jwksUri = readString(document, 'jwks_uri');
  if (!issuer || !authorizationEndpoint || !tokenEndpoint || !jwksUri) {
    throw new Error('Dokumen discovery tidak lengkap.');
  }
  const discovery: OidcDiscovery = { issuer, authorizationEndpoint, tokenEndpoint, jwksUri };
  const userinfoEndpoint = readString(document, 'userinfo_endpoint');
  if (userinfoEndpoint !== null) discovery.userinfoEndpoint = userinfoEndpoint;
  const scopes = document['scopes_supported'];
  if (Array.isArray(scopes)) {
    discovery.scopesSupported = scopes.filter((scope): scope is string => typeof scope === 'string');
  }
  return discovery;
}

/** Decodes the payload of an ID token without verifying its signature. */
export function decodeIdToken(idToken: string): IdTokenClaims {
  const segments = idToken.split('.');
  const payload = segments[1];
  if (segments.length !== 3 || !payload) throw new Error('ID token harus memiliki tiga segmen.');
  const claims = decodeJsonSegment(payload);
  const aud = claims['aud'];
  if (typeof claims['iss'] !== 'string' || !claims['iss'] || typeof claims['sub'] !== 'string' || !claims['sub']) {
    throw new Error('Klaim iss dan sub wajib berupa string non-kosong.');
  }
  if (typeof claims['exp'] !== 'number' || !Number.isFinite(claims['exp']) ||
      typeof claims['iat'] !== 'number' || !Number.isFinite(claims['iat'])) {
    throw new Error('Klaim exp dan iat wajib berupa angka finite.');
  }
  if (typeof aud !== 'string' && !(Array.isArray(aud) && aud.length > 0 && aud.every((entry) => typeof entry === 'string' && entry.length > 0))) {
    throw new Error('Klaim aud tidak valid.');
  }
  return claims as unknown as IdTokenClaims;
}

/** Checks standard claims: expiry, issued-at, issuer, audience and nonce. */
export function validateClaims(
  claims: IdTokenClaims,
  options: ClaimValidationOptions = {},
): ClaimValidationResult {
  const errors: string[] = [];
  const now = options.now ?? Math.floor(Date.now() / 1000);
  const skew = options.clockSkewSeconds ?? 60;
  if (!Number.isFinite(now)) errors.push('Waktu validasi tidak valid.');
  if (!Number.isFinite(skew) || skew < 0) errors.push('Clock skew harus berupa angka non-negatif.');
  if (!Number.isFinite(claims.exp) || !Number.isFinite(claims.iat)) {
    errors.push('Klaim exp dan iat harus berupa angka finite.');
  } else if (Number.isFinite(now) && Number.isFinite(skew) && skew >= 0) {
    if (claims.exp + skew < now) errors.push('ID token sudah kedaluwarsa.');
    if (claims.iat - skew > now) errors.push('ID token diterbitkan di masa depan.');
  }
  if (options.issuer !== undefined && claims.iss !== options.issuer) {
    errors.push(`Issuer tidak cocok: ${claims.iss}.`);
  }
  if (options.audience !== undefined) {
    const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (!audiences.includes(options.audience)) errors.push(`Audience tidak cocok: ${options.audience}.`);
  }
  if (options.nonce !== undefined && claims.nonce !== options.nonce) errors.push('Nonce tidak cocok.');
  return { valid: errors.length === 0, errors };
}
