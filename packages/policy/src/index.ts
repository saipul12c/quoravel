/**
 * @quoravel/policy
 *
 * Mesin kebijakan sederhana: aturan berprioritas dievaluasi berurutan dan
 * keputusan pertama yang cocok menentukan hasil. Tanpa aturan yang cocok,
 * akses ditolak secara default.
 */

export type PolicyEffect = 'allow' | 'deny';

export interface PolicySubject {
  readonly id: string;
  readonly roles?: readonly string[];
}

export interface PolicyContext {
  readonly action: string;
  readonly resource: string;
  readonly subject: PolicySubject;
  readonly attributes?: Readonly<Record<string, unknown>>;
}

export type PolicyMatcher = (context: PolicyContext) => boolean;

export interface PolicyRule {
  readonly id: string;
  readonly effect: PolicyEffect;
  /** Daftar aksi; mendukung `*` dan awalan `foo.*`. */
  readonly actions: readonly string[];
  readonly resources: readonly string[];
  /** Prioritas lebih besar dievaluasi lebih dulu. Default `0`. */
  readonly priority?: number;
  readonly when?: PolicyMatcher;
}

export interface PolicyDecision {
  readonly allowed: boolean;
  readonly effect: PolicyEffect | 'abstain';
  readonly ruleId?: string;
  readonly reason: string;
}

export class PolicyEngine {
  private readonly rules: PolicyRule[] = [];

  add(rule: PolicyRule): this {
    if (!rule.id.trim()) throw new Error('ID aturan kebijakan tidak boleh kosong.');
    if (rule.effect !== 'allow' && rule.effect !== 'deny') throw new Error('Efek aturan kebijakan tidak valid.');
    if (rule.actions.length === 0 || rule.resources.length === 0) {
      throw new Error('Aturan kebijakan harus memiliki action dan resource.');
    }
    if (rule.priority !== undefined && !Number.isFinite(rule.priority)) {
      throw new Error('Prioritas aturan kebijakan harus finite.');
    }
    if (this.rules.some((existing) => existing.id === rule.id)) {
      throw new Error(`Aturan kebijakan "${rule.id}" sudah terdaftar.`);
    }
    this.rules.push({ ...rule, actions: [...rule.actions], resources: [...rule.resources] });
    this.rules.sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0) || a.id.localeCompare(b.id));
    return this;
  }
  remove(id: string): boolean {
    const index = this.rules.findIndex((rule) => rule.id === id);
    if (index === -1) return false;
    this.rules.splice(index, 1);
    return true;
  }

  evaluate(context: PolicyContext): PolicyDecision {
    for (const rule of this.rules) {
      if (!matches(rule.actions, context.action) || !matches(rule.resources, context.resource)) continue;
      if (rule.when !== undefined && !rule.when(context)) continue;
      return rule.effect === 'allow'
        ? { allowed: true, effect: 'allow', ruleId: rule.id, reason: `Diizinkan oleh aturan "${rule.id}".` }
        : { allowed: false, effect: 'deny', ruleId: rule.id, reason: `Ditolak oleh aturan "${rule.id}".` };
    }
    return { allowed: false, effect: 'abstain', reason: 'Tidak ada aturan yang cocok; akses ditolak secara default.' };
  }

  can(context: PolicyContext): boolean {
    return this.evaluate(context).allowed;
  }

  rulesFor(action: string): PolicyRule[] {
    return this.rules
      .filter((rule) => matches(rule.actions, action))
      .map((rule) => ({ ...rule, actions: [...rule.actions], resources: [...rule.resources] }));
  }
}

function matches(patterns: readonly string[], value: string): boolean {
  return patterns.some(
    (pattern) =>
      pattern === '*' || pattern === value || (pattern.endsWith('.*') && value.startsWith(pattern.slice(0, -1))),
  );
}
