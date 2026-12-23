/**
 * @quoravel/oauth
 *
 * OAuth 2.0 helpers: authorization URLs, callback parsing, PKCE and
 * token response normalization. No network calls; compose with fetch.
 */

export interface OAuthClientConfig {
  clientId: string;
  redirectUri: string;
  authorizationEndpoint: string;
  tokenEndpoint: string;
  scopes?: string[];
}

export interface AuthorizationUrlOptions {
  state?: string;
  codeChallenge?: string;
  codeChallengeMethod?: 'S256' | 'plain';
  extraParams?: Record<string, string>;
}

export interface OAuthCallback {
  code: string;
  state: string | null;
}

export interface TokenResponse {
  accessToken: string;
  tokenType: string;
  expiresIn: number | null;
  refreshToken: string | null;
  scope: string[];
}

export interface PkcePair {
  verifier: string;
  challenge: string;
  method: 'S256';
}

/** Encodes bytes as base64url without padding. */
export function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Generates a random hexadecimal string for `state` or verifier values. */
export function randomString(length = 32): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('').slice(0, length);
}

export function createState(length = 32): string {
  return randomString(length);
}

/** Creates an RFC 7636 PKCE verifier/challenge pair using SHA-256. */
export async function createPkcePair(verifierLength = 64): Promise<PkcePair> {
  const verifier = randomString(verifierLength);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return { verifier, challenge: base64UrlEncode(new Uint8Array(digest)), method: 'S256' };
}

const RESERVED_AUTHORIZATION_PARAMS = new Set([
  'response_type',
  'client_id',
  'redirect_uri',
  'scope',
  'state',
  'code_challenge',
  'code_challenge_method',
  'nonce',
  'request',
  'request_uri',
]);

export function buildAuthorizationUrl(
  config: OAuthClientConfig,
  options: AuthorizationUrlOptions = {},
): string {
  const url = new URL(config.authorizationEndpoint);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', config.clientId);
  url.searchParams.set('redirect_uri', config.redirectUri);
  if (config.scopes && config.scopes.length > 0) url.searchParams.set('scope', config.scopes.join(' '));
  if (options.state) url.searchParams.set('state', options.state);
  if (options.codeChallenge) {
    url.searchParams.set('code_challenge', options.codeChallenge);
    url.searchParams.set('code_challenge_method', options.codeChallengeMethod ?? 'S256');
  }
  for (const [name, value] of Object.entries(options.extraParams ?? {})) {
    if (RESERVED_AUTHORIZATION_PARAMS.has(name.toLowerCase())) {
      throw new Error(`Parameter OAuth "${name}" tidak boleh ditimpa melalui extraParams.`);
    }
    url.searchParams.set(name, value);
  }
  return url.toString();
}

/** Parses a callback query string or URLSearchParams into code and state. */
export function parseCallback(input: string | URLSearchParams): OAuthCallback {
  const params = typeof input === 'string' ? new URLSearchParams(input) : input;
  const error = params.get('error');
  if (error) {
    const description = params.get('error_description');
    throw new Error(`OAuth error: ${error}${description ? ` (${description})` : ''}`);
  }
  const code = params.get('code');
  if (!code) throw new Error('Parameter code tidak ditemukan pada callback.');
  return { code, state: params.get('state') };
}

function readString(source: Record<string, unknown>, key: string): string | null {
  const value = source[key];
  return typeof value === 'string' ? value : null;
}

/** Normalizes a raw token endpoint JSON body into a typed response. */
export function parseTokenResponse(raw: Record<string, unknown>): TokenResponse {
  const accessToken = readString(raw, 'access_token');
  if (!accessToken) throw new Error('access_token tidak ditemukan pada respons token.');
  const expiresIn = raw['expires_in'];
  const scope = readString(raw, 'scope');
  return {
    accessToken,
    tokenType: readString(raw, 'token_type') ?? 'Bearer',
    expiresIn: typeof expiresIn === 'number' ? expiresIn : null,
    refreshToken: readString(raw, 'refresh_token'),
    scope: scope ? scope.split(' ') : [],
  };
}
