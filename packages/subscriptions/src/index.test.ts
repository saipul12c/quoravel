import { describe, expect, it } from 'vitest';
import { SubscriptionManager } from './index.js';

describe('SubscriptionManager', () => {
  it('starts, renews, and schedules cancellation with deterministic time', () => {
    let now = new Date('2025-01-31T00:00:00.000Z');
    const manager = new SubscriptionManager(() => now);
    const plan = { id: 'pro', name: 'Pro', period: 'monthly' as const, amount: 1000, currency: 'IDR', trialDays: 7 };
    const subscription = manager.start('customer-1', plan);
    expect(subscription.status).toBe('trialing');
    expect(manager.isActive(subscription.id)).toBe(true);
    const renewed = manager.renew(subscription.id, { ...plan, id: 'team', period: 'yearly' });
    expect(renewed.status).toBe('active');
    expect(renewed.planId).toBe('team');
    expect(manager.cancel(subscription.id).cancelAtPeriodEnd).toBe(true);
    now = new Date('2027-02-01T00:00:00.000Z');
    expect(manager.refresh(subscription.id).status).toBe('expired');
  });

  it('does not expose mutable internal subscription records', () => {
    const manager = new SubscriptionManager(() => new Date('2025-01-01T00:00:00.000Z'));
    const created = manager.start('customer-1', { id: 'basic', name: 'Basic', period: 'monthly', amount: 500, currency: 'IDR' });
    (created as { status: string }).status = 'canceled';
    const read = manager.get(created.id);
    (read as { customerId: string }).customerId = 'other';
    expect(manager.get(created.id)).toMatchObject({ status: 'active', customerId: 'customer-1' });
  });

  it('rejects renewal of canceled subscriptions and unknown ids', () => {
    const manager = new SubscriptionManager();
    const plan = { id: 'basic', name: 'Basic', period: 'monthly' as const, amount: 500, currency: 'IDR' };
    const subscription = manager.start('customer-1', plan);
    manager.cancel(subscription.id, true);
    expect(() => manager.renew(subscription.id, plan)).toThrow();
    expect(() => manager.get('missing')).toThrow();
  });
});
