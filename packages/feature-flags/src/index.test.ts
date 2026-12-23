import { describe, expect, it } from 'vitest';
import { FeatureFlags, bucketFor } from './index.js';

describe('FeatureFlags', () => {
  it('uses stable subject buckets and typed fallback values', () => {
    const flags = new FeatureFlags();
    flags.define({ key: 'new-checkout', enabled: true, value: 'v2', rollout: 50 });
    const subject = 'user-123';
    expect(bucketFor('new-checkout', subject)).toBe(bucketFor('new-checkout', subject));
    expect(flags.isEnabled('new-checkout', { subject })).toBe(bucketFor('new-checkout', subject) < 50);
    expect(flags.value('new-checkout', 'v1', { subject })).toBe(
      bucketFor('new-checkout', subject) < 50 ? 'v2' : 'v1',
    );
    expect(flags.isEnabled('missing')).toBe(false);
  });

  it('isolates stored snapshots from return values and change callbacks', () => {
    const flags = new FeatureFlags({ onChange: (snapshot) => { snapshot.enabled = false; } });
    const returned = flags.define({ key: 'safe', enabled: true });
    returned.enabled = false;
    expect(flags.get('safe')?.enabled).toBe(true);
    expect(flags.list()[0]?.enabled).toBe(true);
    flags.disable('safe');
    expect(flags.get('safe')?.enabled).toBe(false);
  });

  it('clamps rollout and rejects invalid key or non-finite percentage', () => {
    const flags = new FeatureFlags();
    expect(flags.define({ key: 'all', rollout: 150 }).rollout).toBe(100);
    expect(flags.define({ key: 'none', rollout: -10 }).rollout).toBe(0);
    expect(() => flags.define({ key: '', enabled: true })).toThrow();
    expect(() => flags.define({ key: 'invalid', rollout: Number.NaN })).toThrow();
  });
});
