/**
 * @quoravel/ai-workflows
 *
 * Sequential workflow orchestration for multi-step AI pipelines. Steps share
 * a context bag; a failing step can stop the run or be tolerated, and every
 * step reports its status and duration.
 */

export type StepStatus = 'completed' | 'skipped' | 'failed';

export interface WorkflowContext {
  readonly input: unknown;
  set(key: string, value: unknown): this;
  get<T>(key: string): T | undefined;
  require<T>(key: string): T;
  has(key: string): boolean;
  toObject(): Record<string, unknown>;
}

export interface StepResult {
  id: string;
  status: StepStatus;
  durationMs: number;
  error: string | null;
}

export interface WorkflowResult {
  ok: boolean;
  steps: StepResult[];
  context: WorkflowContext;
}

export interface WorkflowStep {
  id: string;
  run: (context: WorkflowContext) => void | Promise<void>;
  /** Skip the step when this returns `true`. */
  when?: (context: WorkflowContext) => boolean;
  /** `continue` records the failure and keeps going. Default `fail`. */
  onError?: 'fail' | 'continue';
}

export class ContextBag implements WorkflowContext {
  private readonly values = new Map<string, unknown>();

  constructor(readonly input: unknown = null) {}

  set(key: string, value: unknown): this {
    this.values.set(key, value);
    return this;
  }

  get<T>(key: string): T | undefined {
    return this.values.get(key) as T | undefined;
  }

  require<T>(key: string): T {
    if (!this.values.has(key)) throw new Error(`Nilai konteks "${key}" belum tersedia.`);
    return this.values.get(key) as T;
  }

  has(key: string): boolean {
    return this.values.has(key);
  }

  toObject(): Record<string, unknown> {
    return Object.fromEntries(this.values);
  }
}

export class Workflow {
  private readonly steps: WorkflowStep[] = [];

  addStep(step: WorkflowStep): this {
    if (this.steps.some((existing) => existing.id === step.id)) {
      throw new Error(`Step "${step.id}" sudah ada.`);
    }
    this.steps.push(step);
    return this;
  }

  /** Runs every step in order against a fresh context. */
  async run(input: unknown = null): Promise<WorkflowResult> {
    const context = new ContextBag(input);
    const steps: StepResult[] = [];
    for (const step of this.steps) {
      if (step.when?.(context) === true) {
        steps.push({ id: step.id, status: 'skipped', durationMs: 0, error: null });
        continue;
      }
      const startedAt = Date.now();
      try {
        await step.run(context);
        steps.push({ id: step.id, status: 'completed', durationMs: Date.now() - startedAt, error: null });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        steps.push({ id: step.id, status: 'failed', durationMs: Date.now() - startedAt, error: message });
        if (step.onError !== 'continue') return { ok: false, steps, context };
      }
    }
    return { ok: steps.every((step) => step.status !== 'failed'), steps, context };
  }
}

export function createWorkflow(steps: readonly WorkflowStep[] = []): Workflow {
  const workflow = new Workflow();
  for (const step of steps) workflow.addStep(step);
  return workflow;
}
