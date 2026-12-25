/**
 * @quoravel/subscriptions
 *
 * Manajemen siklus langganan: mulai, perpanjang, batalkan, dan selaraskan
 * status dengan waktu berjalan.
 */

export type SubscriptionStatus = 'trialing' | 'active' | 'past_due' | 'canceled' | 'expired';

export interface SubscriptionPlan {
  readonly id: string;
  readonly name: string;
  readonly period: 'monthly' | 'yearly';
  readonly amount: number;
  readonly currency: string;
  readonly trialDays?: number;
}

export interface Subscription {
  readonly id: string;
  readonly customerId: string;
  readonly planId: string;
  readonly status: SubscriptionStatus;
  readonly currentPeriodStart: string;
  readonly currentPeriodEnd: string;
  readonly cancelAtPeriodEnd: boolean;
  readonly trialEndsAt?: string;
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

function addPeriod(date: Date, period: 'monthly' | 'yearly'): Date {
  const next = new Date(date);
  if (period === 'yearly') next.setUTCFullYear(next.getUTCFullYear() + 1);
  else next.setUTCMonth(next.getUTCMonth() + 1);
  return next;
}

export class SubscriptionManager {
  private readonly subscriptions = new Map<string, Subscription>();
  private sequence = 0;

  constructor(private readonly now: () => Date = () => new Date()) {}

  start(customerId: string, plan: SubscriptionPlan): Subscription {
    const startedAt = this.now();
    const trialEndsAt =
      plan.trialDays !== undefined && plan.trialDays > 0 ? addDays(startedAt, plan.trialDays) : undefined;
    const subscription: Subscription = {
      id: `sub_${(this.sequence += 1)}`,
      customerId,
      planId: plan.id,
      status: trialEndsAt === undefined ? 'active' : 'trialing',
      currentPeriodStart: startedAt.toISOString(),
      currentPeriodEnd: addPeriod(startedAt, plan.period).toISOString(),
      cancelAtPeriodEnd: false,
      ...(trialEndsAt === undefined ? {} : { trialEndsAt: trialEndsAt.toISOString() }),
    };
    return this.store(subscription);
  }

  get(id: string): Subscription {
    const subscription = this.subscriptions.get(id);
    if (!subscription) throw new Error(`Langganan "${id}" tidak ditemukan.`);
    return { ...subscription };
  }

  cancel(id: string, immediate = false): Subscription {
    const current = this.get(id);
    return this.store(
      immediate
        ? { ...current, status: 'canceled', cancelAtPeriodEnd: false }
        : { ...current, cancelAtPeriodEnd: true },
    );
  }

  renew(id: string, plan: SubscriptionPlan): Subscription {
    const current = this.get(id);
    if (current.status === 'canceled' || current.status === 'expired') {
      throw new Error(`Langganan "${id}" tidak dapat diperpanjang.`);
    }
    const periodEnd = new Date(current.currentPeriodEnd);
    return this.store({
      ...current,
      planId: plan.id,
      status: 'active',
      currentPeriodStart: current.currentPeriodEnd,
      currentPeriodEnd: addPeriod(periodEnd, plan.period).toISOString(),
    });
  }

  /** Menyelaraskan status dengan jam sekarang; aman dipanggil berulang. */
  refresh(id: string): Subscription {
    const current = this.get(id);
    const now = this.now().getTime();
    if (current.status === 'trialing' && current.trialEndsAt !== undefined && now > new Date(current.trialEndsAt).getTime()) {
      return this.store({ ...current, status: 'active' });
    }
    const periodEnded = now > new Date(current.currentPeriodEnd).getTime();
    if ((current.status === 'active' || current.status === 'trialing') && periodEnded) {
      return this.store({ ...current, status: current.cancelAtPeriodEnd ? 'expired' : 'past_due' });
    }
    return current;
  }

  isActive(id: string): boolean {
    const status = this.refresh(id).status;
    return status === 'active' || status === 'trialing';
  }

  private store(subscription: Subscription): Subscription {
    const snapshot = { ...subscription };
    this.subscriptions.set(subscription.id, snapshot);
    return { ...snapshot };
  }
}
