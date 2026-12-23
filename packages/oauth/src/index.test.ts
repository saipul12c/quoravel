import { describe, expect, it } from 'vitest';
import { buildAuthorizationUrl } from './index.js';

const config = {
  clientId: 'client-123',
  redirectUri: 'https://app.example.test/callback',
  authorizationEndpoint: 'https://id.example.test/authorize',
  tokenEndpoint: 'https://id.example.test/token',
};

describe('buildAuthorizationUrl', () => {
  it('preserves configured protocol parameters against extraParams overrides', () => {
    for (const name of ['client_id', 'redirect_uri', 'response_type', 'state', 'code_challenge', 'nonce']) {
      expect(() => buildAuthorizationUrl(config, { state: 'csrf', extraParams: { [name]: 'attacker-value' } }))
        .toThrow(/tidak boleh ditimpa/);
    }
  });

  it('allows provider-specific parameters', () => {
    const url = new URL(buildAuthorizationUrl(config, { extraParams: { prompt: 'consent', access_type: 'offline' } }));
    expect(url.searchParams.get('client_id')).toBe(config.clientId);
    expect(url.searchParams.get('redirect_uri')).toBe(config.redirectUri);
    expect(url.searchParams.get('prompt')).toBe('consent');
    expect(url.searchParams.get('access_type')).toBe('offline');
  });
});
