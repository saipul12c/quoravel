/**
 * @quoravel/feature-flags
 *
 * Feature flag management with boolean toggles, typed values and percentage
 * rollouts. Rollout bucketing is deterministic per subject, so a subject keeps
 * the same decision across calls and processes.
 */

export type FlagValue = boolean | string | number;

export interface FlagContext {
  /** Stable subject (user, tenant, device). Defaults to `anonymous`. */
  subject?: string;
  attributes?: Record<string, string | number | boolean>;
}

export interface FlagDefinition {
  key: string;
  enabled?: boolean;
  /** Value returned when enabled and inside the rollout. */
  value?: FlagValue;
  /** Percentage (0-100) of subjects that see the flag. Default `100`. */
  rollout?: number;
}

export interface FlagSnapshot {
  key: string;
  enabled: boolean;
  value: FlagValue | undefined;
  rollout: number;
}

export interface FeatureFlagsOptions {
  /** Receives every change to a flag definition. */
  onChange?: (snapshot: FlagSnapshot) => void;
}

/** FNV-1a hash, stable across runtimes. */
export function hashString(value: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** Deterministic bucket in `[0, 100)` for a subject and flag key. */
export function bucketFor(key: string, subject: string): number {
  return hashString(`${key}:${subject}`) % 100;
}

export class FeatureFlags {
  private readonly flags = new Map<string, FlagSnapshot>();
  private readonly onChange: ((snapshot: FlagSnapshot) => void) | undefined;

  constructor(options: FeatureFlagsOptions = {}) {
    this.onChange = options.onChange;
  }

  /** Registers or replaces a flag definition. */
  define(definition: FlagDefinition): FlagSnapshot {
    if (!definition.key.trim()) throw new Error('Key feature flag tidak boleh kosong.');
    const rollout = definition.rollout ?? 100;
    if (!Number.isFinite(rollout)) throw new Error('Rollout feature flag harus berupa angka finite.');
    const snapshot: FlagSnapshot = {
      key: definition.key,
      enabled: definition.enabled ?? false,
      value: definition.value,
      rollout: Math.min(100, Math.max(0, rollout)),
    };
    this.flags.set(snapshot.key, snapshot);
    this.onChange?.({ ...snapshot });
    return { ...snapshot };
  }

  enable(key: string): boolean {
    return this.setEnabled(key, true);
  }

  disable(key: string): boolean {
    return this.setEnabled(key, false);
  }

  /** Whether `key` is enabled for the subject; unknown flags are `false`. */
  isEnabled(key: string, context: FlagContext = {}): boolean {
    const flag = this.flags.get(key);
    if (flag === undefined || !flag.enabled) return false;
    return this.inRollout(flag, context);
  }

  /** Typed value of `key`, or `fallback` when disabled, unknown or outside the rollout. */
  value(key: string, fallback: FlagValue, context: FlagContext = {}): FlagValue {
    const flag = this.flags.get(key);
    if (flag === undefined || !flag.enabled || flag.value === undefined) return fallback;
    return this.inRollout(flag, context) ? flag.value : fallback;
  }

  get(key: string): FlagSnapshot | undefined {
    const flag = this.flags.get(key);
    return flag === undefined ? undefined : { ...flag };
  }

  list(): FlagSnapshot[] {
    return [...this.flags.values()].map((flag) => ({ ...flag }));
  }

  remove(key: string): boolean {
    return this.flags.delete(key);
  }

  private setEnabled(key: string, enabled: boolean): boolean {
    const flag = this.flags.get(key);
    if (flag === undefined) return false;
    flag.enabled = enabled;
    this.onChange?.({ ...flag });
    return true;
  }

  private inRollout(flag: FlagSnapshot, context: FlagContext): boolean {
    if (flag.rollout >= 100) return true;
    return bucketFor(flag.key, context.subject ?? 'anonymous') < flag.rollout;
  }
}

export function createFeatureFlags(options: FeatureFlagsOptions = {}): FeatureFlags {
  return new FeatureFlags(options);
}
