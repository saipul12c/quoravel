/**
 * @quoravel/ai-evaluation
 *
 * Evaluation harness with validated metrics, bounded concurrency, retries,
 * per-case timeouts, cancellation, and deterministic reports.
 */
export interface EvalCase {
  id: string;
  input: string;
  expected: string;
  metadata?: Readonly<Record<string, unknown>>;
}

export interface Metric {
  name: string;
  /** Returns a score between 0 and 1. */
  score(expected: string, actual: string): number;
}

export interface CaseResult {
  caseId: string;
  actual: string;
  scores: Record<string, number>;
  averageScore: number;
  error: string | null;
  attempts: number;
  durationMs: number;
  cancelled: boolean;
}

export interface EvalReport {
  total: number;
  passed: number;
  failed: number;
  averageScore: number;
  results: CaseResult[];
  cancelled: boolean;
  durationMs: number;
  metrics: string[];
  threshold: number;
}

export interface EvalRunContext {
  readonly caseId: string;
  readonly signal: AbortSignal;
}

export interface EvaluateOptions {
  /** Metrics to apply. Defaults to every registered metric. */
  metrics?: readonly string[];
  /** A case passes when its average score is at least this value. Default 0.5. */
  threshold?: number;
  /** Maximum cases evaluated at once. Defaults to 1. */
  concurrency?: number;
  /** Number of retries after the first runner attempt. Defaults to 0. */
  retries?: number;
  /** Per-attempt timeout in milliseconds. 0 disables the timeout. */
  timeoutMs?: number;
  /** Cancels pending and active case executions. */
  signal?: AbortSignal;
  onCaseComplete?: (result: Readonly<CaseResult>) => void | Promise<void>;
}

export type EvalRunner = (input: string, context?: EvalRunContext) => string | Promise<string>;

function tokenize(text: string): Set<string> {
  return new Set(text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((token) => token.length > 0));
}

/** Exact-match metric: 1 when equal after trimming, otherwise 0. */
export const exactMatch: Metric = {
  name: 'exact-match',
  score: (expected, actual) => expected.trim() === actual.trim() ? 1 : 0,
};

/** Jaccard similarity over word sets. */
export const tokenSimilarity: Metric = {
  name: 'token-similarity',
  score: (expected, actual) => {
    const left = tokenize(expected);
    const right = tokenize(actual);
    if (left.size === 0 && right.size === 0) return 1;
    let intersection = 0;
    for (const token of left) if (right.has(token)) intersection += 1;
    const union = left.size + right.size - intersection;
    return union === 0 ? 1 : intersection / union;
  },
};

/** 1 when actual contains expected, otherwise 0. */
export const contains: Metric = {
  name: 'contains',
  score: (expected, actual) => actual.includes(expected) ? 1 : 0,
};

function validateOptions(options: EvaluateOptions): {
  threshold: number; concurrency: number; retries: number; timeoutMs: number;
} {
  const threshold = options.threshold ?? 0.5;
  const concurrency = options.concurrency ?? 1;
  const retries = options.retries ?? 0;
  const timeoutMs = options.timeoutMs ?? 0;
  if (!Number.isFinite(threshold) || threshold < 0 || threshold > 1) {
    throw new RangeError('Threshold harus berada pada rentang 0..1.');
  }
  if (!Number.isInteger(concurrency) || concurrency < 1) {
    throw new RangeError('Concurrency harus integer positif.');
  }
  if (!Number.isInteger(retries) || retries < 0) {
    throw new RangeError('Retries harus integer non-negatif.');
  }
  if (!Number.isFinite(timeoutMs) || timeoutMs < 0) {
    throw new RangeError('Timeout harus berupa angka finite non-negatif.');
  }
  return { threshold, concurrency, retries, timeoutMs };
}

export class Evaluator {
  private readonly metrics = new Map<string, Metric>();

  constructor(metrics: readonly Metric[] = [exactMatch, tokenSimilarity]) {
    for (const metric of metrics) this.addMetric(metric);
  }

  addMetric(metric: Metric): this {
    if (!metric || typeof metric.name !== 'string' || !metric.name.trim() || typeof metric.score !== 'function') {
      throw new Error('Definisi metrik evaluasi tidak valid.');
    }
    this.metrics.set(metric.name, metric);
    return this;
  }

  listMetrics(): string[] { return [...this.metrics.keys()]; }

  async evaluate(
    cases: readonly EvalCase[],
    runner: EvalRunner,
    options: EvaluateOptions = {},
  ): Promise<EvalReport> {
    if (typeof runner !== 'function') throw new TypeError('Runner evaluasi harus berupa fungsi.');
    const config = validateOptions(options);
    const names = options.metrics ?? this.listMetrics();
    if (new Set(names).size !== names.length) throw new Error('Daftar metrik evaluasi tidak boleh duplikat.');
    const selected = names.map((name) => {
      const metric = this.metrics.get(name);
      if (!metric) throw new Error('Metrik "' + name + '" tidak terdaftar.');
      return metric;
    });
    const ids = new Set<string>();
    for (const item of cases) {
      if (!item || typeof item.id !== 'string' || !item.id.trim() ||
        typeof item.input !== 'string' || typeof item.expected !== 'string') {
        throw new Error('Setiap kasus evaluasi wajib memiliki id, input, dan expected yang valid.');
      }
      if (ids.has(item.id)) throw new Error('ID kasus evaluasi "' + item.id + '" duplikat.');
      ids.add(item.id);
    }

    const startedAt = Date.now();
    const results = new Array<CaseResult>(cases.length);
    let cursor = 0;
    const evaluateCase = async (testCase: EvalCase): Promise<CaseResult> => {
      const caseStartedAt = Date.now();
      let actual = '';
      let error: string | null = null;
      let attempts = 0;
      let cancelled = false;

      for (let attempt = 1; attempt <= config.retries + 1; attempt += 1) {
        attempts = attempt;
        if (options.signal?.aborted) {
          error = 'Evaluasi dibatalkan.';
          cancelled = true;
          break;
        }
        const controller = new AbortController();
        const abortFromParent = (): void => controller.abort(options.signal?.reason);
        options.signal?.addEventListener('abort', abortFromParent, { once: true });
        let timer: ReturnType<typeof setTimeout> | undefined;
        let rejectAbort!: (reason: Error) => void;
        const aborted = new Promise<never>((_, reject) => { rejectAbort = reject; });
        const onAbort = (): void => rejectAbort(new Error('Evaluasi dibatalkan.'));
        controller.signal.addEventListener('abort', onAbort, { once: true });
        if (config.timeoutMs > 0) timer = setTimeout(() => controller.abort(new Error('timeout')), config.timeoutMs);
        try {
          actual = await Promise.race([
            Promise.resolve().then(() => runner(testCase.input, { caseId: testCase.id, signal: controller.signal })),
            aborted,
          ]);
          error = null;
          break;
        } catch (caught) {
          cancelled = controller.signal.aborted && options.signal?.aborted === true;
          const timedOut = controller.signal.aborted && controller.signal.reason instanceof Error &&
            controller.signal.reason.message === 'timeout';
          error = cancelled ? 'Evaluasi dibatalkan.' :
            timedOut ? 'Kasus "' + testCase.id + '" melewati timeout ' + config.timeoutMs + ' ms.' :
              caught instanceof Error ? caught.message : String(caught);
          if (cancelled || attempt > config.retries) break;
        } finally {
          if (timer !== undefined) clearTimeout(timer);
          options.signal?.removeEventListener('abort', abortFromParent);
          controller.signal.removeEventListener('abort', onAbort);
        }
      }

      const scores: Record<string, number> = {};
      if (error === null) {
        try {
          for (const metric of selected) {
            const score = metric.score(testCase.expected, actual);
            if (!Number.isFinite(score) || score < 0 || score > 1) {
              throw new Error('Metrik "' + metric.name + '" menghasilkan skor di luar rentang 0..1.');
            }
            scores[metric.name] = score;
          }
        } catch (caught) {
          error = caught instanceof Error ? caught.message : String(caught);
        }
      }
      const values = Object.values(scores);
      const averageScore = values.length === 0 ? 0 : values.reduce((sum, value) => sum + value, 0) / values.length;
      return {
        caseId: testCase.id, actual: error && scores.length === 0 ? actual : actual,
        scores, averageScore, error, attempts, durationMs: Date.now() - caseStartedAt, cancelled,
      };
    };

    const worker = async (): Promise<void> => {
      while (true) {
        const index = cursor++;
        if (index >= cases.length) return;
        const testCase = cases[index]!;
        const result = await evaluateCase(testCase);
        results[index] = result;
        try { await options.onCaseComplete?.(result); } catch { /* Observer errors do not fail evaluation. */ }
      }
    };
    await Promise.all(Array.from({ length: Math.min(config.concurrency, cases.length) }, () => worker()));

    const averageScore = results.length === 0 ? 0 :
      results.reduce((sum, result) => sum + result.averageScore, 0) / results.length;
    const passed = results.filter((result) => result.error === null && result.averageScore >= config.threshold).length;
    const cancelled = results.some((result) => result.cancelled);
    return {
      total: results.length, passed, failed: results.length - passed, averageScore,
      results, cancelled, durationMs: Date.now() - startedAt, metrics: names.slice(), threshold: config.threshold,
    };
  }
}

export function createEvaluator(metrics: readonly Metric[] = [exactMatch, tokenSimilarity]): Evaluator {
  return new Evaluator(metrics);
}
