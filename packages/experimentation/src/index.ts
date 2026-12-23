/**
 * @quoravel/experimentation
 *
 * A/B testing: weighted experiments, deterministic assignment per subject and
 * exposure tracking with per-variant counters.
 */

export interface Variant {
  name: string;
  /** Relative weight; weights are normalised. Default `1`. */
  weight?: number;
}

export interface ExperimentDefinition {
  key: string;
  variants: Variant[];
  /** Disabled experiments never assign subjects. Default `true`. */
  enabled?: boolean;
}

export interface Assignment {
  experiment: string;
  variant: string;
  subject: string;
  at: number;
}

export interface VariantResult {
  variant: string;
  exposures: number;
}

export interface ExperimentResult {
  experiment: string;
  variants: VariantResult[];
}

export interface ExperimentationOptions {
  now?: () => number;
  onExposure?: (assignment: Assignment) => void;
}

interface ExperimentState {
  definition: ExperimentDefinition;
  assignments: Map<string, string>;
  exposures: Map<string, number>;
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

export class Experimentation {
  private readonly experiments = new Map<string, ExperimentState>();
  private readonly now: () => number;
  private readonly onExposure: ((assignment: Assignment) => void) | undefined;

  constructor(options: ExperimentationOptions = {}) {
    this.now = options.now ?? (() => Date.now());
    this.onExposure = options.onExposure;
  }

  /** Registers or replaces an experiment, keeping existing assignments. */
  define(definition: ExperimentDefinition): void {
    if (definition.variants.length === 0) {
      throw new Error('Eksperimen membutuhkan minimal satu varian.');
    }
    const existing = this.experiments.get(definition.key);
    this.experiments.set(definition.key, {
      definition,
      assignments: existing?.assignments ?? new Map<string, string>(),
      exposures: existing?.exposures ?? new Map<string, number>(),
    });
  }

  /** Assigns `subject` to a variant (sticky) and records an exposure. */
  assign(experiment: string, subject: string): Assignment | undefined {
    const state = this.experiments.get(experiment);
    if (state === undefined || state.definition.enabled === false) return undefined;

    let variant = state.assignments.get(subject);
    if (variant === undefined) {
      variant = this.pickVariant(state.definition, subject);
      state.assignments.set(subject, variant);
    }
    state.exposures.set(variant, (state.exposures.get(variant) ?? 0) + 1);

    const assignment: Assignment = { experiment, variant, subject, at: this.now() };
    this.onExposure?.(assignment);
    return assignment;
  }

  /** Variant name for `subject`, or `undefined` when the experiment is off. */
  variant(experiment: string, subject: string): string | undefined {
    const state = this.experiments.get(experiment);
    if (state === undefined || state.definition.enabled === false) return undefined;
    const existing = state.assignments.get(subject);
    if (existing !== undefined) return existing;
    const variant = this.pickVariant(state.definition, subject);
    state.assignments.set(subject, variant);
    return variant;
  }

  /** Per-variant exposure counts for every known experiment. */
  results(): ExperimentResult[] {
    return [...this.experiments.entries()].map(([experiment, state]) => ({
      experiment,
      variants: state.definition.variants.map((variant) => ({
        variant: variant.name,
        exposures: state.exposures.get(variant.name) ?? 0,
      })),
    }));
  }

  /** Clears assignments/exposures for one experiment, or everything. */
  reset(experiment?: string): void {
    if (experiment === undefined) {
      this.experiments.clear();
      return;
    }
    const state = this.experiments.get(experiment);
    state?.assignments.clear();
    state?.exposures.clear();
  }

  private pickVariant(definition: ExperimentDefinition, subject: string): string {
    const variants = definition.variants;
    const total = variants.reduce((sum, variant) => sum + Math.max(0, variant.weight ?? 1), 0);
    if (total <= 0) return variants[0]?.name ?? 'control';

    const bucket = hashString(`${definition.key}:${subject}`) % total;
    let cursor = 0;
    for (const variant of variants) {
      cursor += Math.max(0, variant.weight ?? 1);
      if (bucket < cursor) return variant.name;
    }
    return variants[variants.length - 1]?.name ?? 'control';
  }
}

export function createExperiments(options: ExperimentationOptions = {}): Experimentation {
  return new Experimentation(options);
}
