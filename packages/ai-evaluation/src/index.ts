/**
 * @quoravel/ai-evaluation
 *
 * Small evaluation harness: register scoring metrics, run cases through a
 * model callback, and aggregate the results into a report.
 */

export interface EvalCase {
  id: string;
  input: string;
  expected: string;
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
}

export interface EvalReport {
  total: number;
  passed: number;
  failed: number;
  averageScore: number;
  results: CaseResult[];
}

export interface EvaluateOptions {
  /** Metrics to apply. Defaults to every registered metric. */
  metrics?: readonly string[];
  /** A case passes when its average score is at least this value. Default `0.5`. */
  threshold?: number;
}

export type EvalRunner = (input: string) => string | Promise<string>;

function tokenize(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((token) => token.length > 0),
  );
}

/** Exact-match metric: 1 when equal after trimming, otherwise 0. */
export const exactMatch: Metric = {
  name: 'exact-match',
  score: (expected, actual) => (expected.trim() === actual.trim() ? 1 : 0),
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

/** 1 when `actual` contains `expected`, otherwise 0. */
export const contains: Metric = {
  name: 'contains',
  score: (expected, actual) => (actual.includes(expected) ? 1 : 0),
};

export class Evaluator {
  private readonly metrics = new Map<string, Metric>();

  constructor(metrics: readonly Metric[] = [exactMatch, tokenSimilarity]) {
    for (const metric of metrics) this.addMetric(metric);
  }

  addMetric(metric: Metric): this {
    this.metrics.set(metric.name, metric);
    return this;
  }

  listMetrics(): string[] {
    return [...this.metrics.keys()];
  }

  async evaluate(
    cases: readonly EvalCase[],
    runner: EvalRunner,
    options: EvaluateOptions = {},
  ): Promise<EvalReport> {
    const names = options.metrics ?? this.listMetrics();
    const threshold = options.threshold ?? 0.5;
    const selected = names.map((name) => {
      const metric = this.metrics.get(name);
      if (!metric) throw new Error(`Metrik "${name}" tidak terdaftar.`);
      return metric;
    });
    const results: CaseResult[] = [];
    for (const testCase of cases) {
      try {
        const actual = await runner(testCase.input);
        const scores: Record<string, number> = {};
        for (const metric of selected) scores[metric.name] = metric.score(testCase.expected, actual);
        const values = Object.values(scores);
        const averageScore =
          values.length === 0 ? 0 : values.reduce((sum, value) => sum + value, 0) / values.length;
        results.push({ caseId: testCase.id, actual, scores, averageScore, error: null });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        results.push({ caseId: testCase.id, actual: '', scores: {}, averageScore: 0, error: message });
      }
    }
    const averageScore =
      results.length === 0
        ? 0
        : results.reduce((sum, result) => sum + result.averageScore, 0) / results.length;
    const passed = results.filter((result) => result.error === null && result.averageScore >= threshold).length;
    return { total: results.length, passed, failed: results.length - passed, averageScore, results };
  }
}

export function createEvaluator(metrics: readonly Metric[] = [exactMatch, tokenSimilarity]): Evaluator {
  return new Evaluator(metrics);
}
