import { describe, expect, it } from 'vitest';
import { TOKEN } from './index.js';
import type { AppEnvironment, AuthGuardContract, ContainerContract, ErrorEnvelope, HttpContextContract, Middleware, SessionStoreContract, SqlDriverContract } from './index.js';

describe('@quoravel/contracts public surface', () => {
  it('exports stable globally registered service tokens', () => {
    expect(TOKEN.Application).toBe(Symbol.for('quoravel.application'));
    expect(TOKEN.Container).toBe(Symbol.for('quoravel.container'));
    expect(TOKEN.Database).toBe(Symbol.for('quoravel.database'));
    expect(TOKEN.Auth).toBe(Symbol.for('quoravel.auth'));
  });

  it('keeps public contracts structurally composable', () => {
    const contracts = [
      null as unknown as ContainerContract,
      null as unknown as AuthGuardContract<{ id: number }>,
      null as unknown as SessionStoreContract,
      null as unknown as SqlDriverContract,
      null as unknown as HttpContextContract,
      null as unknown as Middleware,
    ];
    const error: ErrorEnvelope = { error: { code: 'INTERNAL_ERROR', message: 'failed' } };
    const environment: AppEnvironment = { APP_ENV: 'test', PORT: '3000' };
    expect(contracts).toHaveLength(6);
    expect(error.error.code).toBe('INTERNAL_ERROR');
    expect(environment.APP_ENV).toBe('test');
  });
});
