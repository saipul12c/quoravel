/**
 * @quoravel/ai-workflows
 *
 * Dependency-aware workflow orchestration with retries, cancellation,
 * timeouts, checkpoints, and resumable execution.
 */
export type StepStatus = 'completed' | 'skipped' | 'failed' | 'cancelled';

export interface WorkflowContext {
  readonly input: unknown;
  readonly signal: AbortSignal;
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
  attempts: number;
  skippedReason?: string;
}

export interface WorkflowResult {
  ok: boolean;
  cancelled: boolean;
  runId: string;
  steps: StepResult[];
  context: WorkflowContext;
}

export interface WorkflowStep {
  id: string;
  run: (context: WorkflowContext) => void | Promise<void>;
  /** Skip the step when this returns true. */
  when?: (context: WorkflowContext) => boolean;
  /** Step dependencies. Dependencies must complete successfully first. */
  dependsOn?: readonly string[];
  /** Number of retries after the first attempt. Defaults to 0. */
  retry?: number;
  /** Per-attempt timeout in milliseconds. 0 disables the timeout. */
  timeoutMs?: number;
  /** continue records a failure and keeps independent steps going. Default fail. */
  onError?: 'fail' | 'continue';
}

export interface WorkflowCheckpoint {
  version: 1;
  runId: string;
  input: unknown;
  context: Record<string, unknown>;
  completedStepIds: string[];
  steps: StepResult[];
  updatedAt: number;
}

export interface WorkflowCheckpointAdapter {
  load(runId: string): Promise<WorkflowCheckpoint | null>;
  save(checkpoint: WorkflowCheckpoint): Promise<void>;
  remove?(runId: string): Promise<void>;
}

export interface WorkflowRunOptions {
  runId?: string;
  signal?: AbortSignal;
  checkpoint?: WorkflowCheckpointAdapter;
  resume?: boolean;
  resumeFrom?: WorkflowCheckpoint;
  onStepEvent?: (event: { stepId: string; status: StepStatus; attempt: number }) => void | Promise<void>;
}

export class ContextBag implements WorkflowContext {
  private readonly values = new Map<string, unknown>();
  private currentSignal: AbortSignal;

  constructor(readonly input: unknown = null, signal: AbortSignal = new AbortController().signal) {
    this.currentSignal = signal;
  }

  get signal(): AbortSignal { return this.currentSignal; }
  /** @internal Used by the workflow runner to expose the active step signal. */
  setSignal(signal: AbortSignal): void { this.currentSignal = signal; }

  set(key: string, value: unknown): this {
    if (!key.trim()) throw new Error('Kunci konteks tidak boleh kosong.');
    this.values.set(key, value);
    return this;
  }

  get<T>(key: string): T | undefined { return this.values.get(key) as T | undefined; }

  require<T>(key: string): T {
    if (!this.values.has(key)) throw new Error('Nilai konteks "' + key + '" belum tersedia.');
    return this.values.get(key) as T;
  }

  has(key: string): boolean { return this.values.has(key); }
  toObject(): Record<string, unknown> { return Object.fromEntries(this.values); }

  /** @internal Restores values from a previously saved checkpoint. */
  restore(values: Record<string, unknown>): void {
    this.values.clear();
    for (const [key, value] of Object.entries(values)) this.values.set(key, value);
  }
}

function validateStep(step: WorkflowStep): void {
  if (!step || typeof step !== 'object' || typeof step.id !== 'string' || !/^[\w-]+$/.test(step.id)) {
    throw new Error('ID step tidak valid.');
  }
  if (typeof step.run !== 'function') throw new Error('Step "' + step.id + '" harus memiliki fungsi run.');
  if (step.retry !== undefined && (!Number.isInteger(step.retry) || step.retry < 0)) {
    throw new RangeError('Retry step "' + step.id + '" harus berupa integer non-negatif.');
  }
  if (step.timeoutMs !== undefined && (!Number.isFinite(step.timeoutMs) || step.timeoutMs < 0)) {
    throw new RangeError('Timeout step "' + step.id + '" harus berupa angka finite non-negatif.');
  }
  if (step.dependsOn && (!Array.isArray(step.dependsOn) || step.dependsOn.some((id) => typeof id !== 'string' || !id))) {
    throw new Error('dependsOn step "' + step.id + '" tidak valid.');
  }
}

export class Workflow {
  private readonly steps: WorkflowStep[] = [];

  addStep(step: WorkflowStep): this {
    validateStep(step);
    if (this.steps.some((existing) => existing.id === step.id)) {
      throw new Error('Step "' + step.id + '" sudah ada.');
    }
    this.steps.push({
      ...step,
      ...(step.dependsOn ? { dependsOn: [...step.dependsOn] } : {}),
    });
    return this;
  }

  private orderedSteps(): WorkflowStep[] {
    const byId = new Map(this.steps.map((step) => [step.id, step]));
    const visiting = new Set<string>();
    const visited = new Set<string>();
    const ordered: WorkflowStep[] = [];
    const visit = (step: WorkflowStep): void => {
      if (visited.has(step.id)) return;
      if (visiting.has(step.id)) throw new Error('Dependency cycle terdeteksi pada step "' + step.id + '".');
      visiting.add(step.id);
      for (const dependency of step.dependsOn ?? []) {
        const target = byId.get(dependency);
        if (!target) throw new Error('Dependency "' + dependency + '" untuk step "' + step.id + '" tidak ditemukan.');
        visit(target);
      }
      visiting.delete(step.id);
      visited.add(step.id);
      ordered.push(step);
    };
    for (const step of this.steps) visit(step);
    return ordered;
  }

  async run(input: unknown = null, options: WorkflowRunOptions = {}): Promise<WorkflowResult> {
    const runId = options.runId ?? options.resumeFrom?.runId ?? 'workflow-' + Date.now().toString(36);
    let checkpoint = options.resumeFrom ?? null;
    if (!checkpoint && options.resume && options.checkpoint) checkpoint = await options.checkpoint.load(runId);
    if (checkpoint && (checkpoint.version !== 1 || checkpoint.runId !== runId)) {
      throw new Error('Checkpoint workflow tidak valid atau runId tidak cocok.');
    }

    const context = new ContextBag(checkpoint ? checkpoint.input : input, options.signal);
    const restoredCompleted = new Set(checkpoint?.completedStepIds ?? []);
    // Only successful steps are durable completion points. Failed/skipped steps are reevaluated on resume.
    const results: StepResult[] = checkpoint
      ? checkpoint.steps.filter((step) => step.status === 'completed' && restoredCompleted.has(step.id)).map((step) => ({ ...step }))
      : [];
    const completed = new Set(results.map((step) => step.id));
    if (checkpoint) context.restore(checkpoint.context);

    const persist = async (): Promise<void> => {
      if (!options.checkpoint) return;
      await options.checkpoint.save({
        version: 1, runId, input: context.input, context: context.toObject(),
        completedStepIds: [...completed], steps: results.map((step) => ({ ...step })),
        updatedAt: Date.now(),
      });
    };

    for (const step of this.orderedSteps()) {
      if (completed.has(step.id)) continue;
      if (options.signal?.aborted) {
        results.push({ id: step.id, status: 'cancelled', durationMs: 0, error: 'Workflow dibatalkan.', attempts: 0 });
        return { ok: false, cancelled: true, runId, steps: results, context };
      }

      const failedDependency = (step.dependsOn ?? []).find((id) => !completed.has(id));
      if (failedDependency) {
        results.push({
          id: step.id, status: 'skipped', durationMs: 0, error: null, attempts: 0,
          skippedReason: 'Dependency "' + failedDependency + '" tidak selesai dengan sukses.',
        });
        await persist();
        continue;
      }

      let shouldSkip = false;
      try { shouldSkip = step.when?.(context) === true; }
      catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        results.push({ id: step.id, status: 'failed', durationMs: 0, error: message, attempts: 0 });
        await persist();
        if (step.onError !== 'continue') return { ok: false, cancelled: false, runId, steps: results, context };
        continue;
      }
      if (shouldSkip) {
        results.push({ id: step.id, status: 'skipped', durationMs: 0, error: null, attempts: 0 });
        await persist();
        continue;
      }

      const startedAt = Date.now();
      const maxAttempts = (step.retry ?? 0) + 1;
      let finalError: string | null = null;
      let attempts = 0;
      let cancelled = false;

      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        attempts = attempt;
        const controller = new AbortController();
        const abortFromParent = (): void => controller.abort(options.signal?.reason);
        options.signal?.addEventListener('abort', abortFromParent, { once: true });
        context.setSignal(controller.signal);
        let timer: ReturnType<typeof setTimeout> | undefined;
        let rejectAbort!: (reason: Error) => void;
        const aborted = new Promise<never>((_, reject) => { rejectAbort = reject; });
        const onAbort = (): void => rejectAbort(new Error('Step dibatalkan.'));
        controller.signal.addEventListener('abort', onAbort, { once: true });
        if (step.timeoutMs && step.timeoutMs > 0) {
          timer = setTimeout(() => controller.abort(new Error('timeout')), step.timeoutMs);
        }
        try {
          const execution = Promise.resolve().then(() => step.run(context));
          await Promise.race([execution, aborted]);
          finalError = null;
          await options.onStepEvent?.({ stepId: step.id, status: 'completed', attempt });
          break;
        } catch (error) {
          cancelled = controller.signal.aborted && options.signal?.aborted === true;
          const timedOut = controller.signal.aborted && controller.signal.reason instanceof Error &&
            controller.signal.reason.message === 'timeout';
          finalError = timedOut ? 'Step "' + step.id + '" melewati timeout ' + step.timeoutMs + ' ms.' :
            cancelled ? 'Workflow dibatalkan.' : error instanceof Error ? error.message : String(error);
          await options.onStepEvent?.({ stepId: step.id, status: cancelled ? 'cancelled' : 'failed', attempt });
          if (cancelled || attempt === maxAttempts) break;
        } finally {
          if (timer !== undefined) clearTimeout(timer);
          options.signal?.removeEventListener('abort', abortFromParent);
          controller.signal.removeEventListener('abort', onAbort);
          context.setSignal(options.signal ?? new AbortController().signal);
        }
      }

      const status: StepStatus = cancelled ? 'cancelled' : finalError === null ? 'completed' : 'failed';
      results.push({ id: step.id, status, durationMs: Date.now() - startedAt, error: finalError, attempts });
      if (status === 'completed') completed.add(step.id);
      await persist();
      if (status === 'cancelled') return { ok: false, cancelled: true, runId, steps: results, context };
      if (status === 'failed' && step.onError !== 'continue') return { ok: false, cancelled: false, runId, steps: results, context };
    }

    return {
      ok: results.every((step) => step.status !== 'failed' && step.status !== 'cancelled'),
      cancelled: false, runId, steps: results, context,
    };
  }
}

export function createWorkflow(steps: readonly WorkflowStep[] = []): Workflow {
  const workflow = new Workflow();
  for (const step of steps) workflow.addStep(step);
  return workflow;
}
