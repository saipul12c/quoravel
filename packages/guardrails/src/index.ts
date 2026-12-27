/**
 * @quoravel/guardrails
 *
 * Composable safety checks for AI input and output. Each guardrail returns a
 * verdict; the pipeline aggregates violations and can block or redact text.
 */

export type Severity = 'low' | 'medium' | 'high';

export interface GuardrailInput {
  text: string;
  direction: 'input' | 'output';
}

export interface GuardrailResult {
  allowed: boolean;
  severity: Severity;
  reason: string | null;
  /** Optional replacement text (e.g. redacted PII). */
  replacement?: string;
}

export interface Guardrail {
  name: string;
  check(input: GuardrailInput): GuardrailResult | Promise<GuardrailResult>;
}

export interface GuardrailViolation {
  guardrail: string;
  severity: Severity;
  reason: string;
}

export interface GuardrailVerdict {
  allowed: boolean;
  text: string;
  violations: GuardrailViolation[];
}

const severities = new Set<Severity>(['low', 'medium', 'high']);

export class GuardrailError extends Error {
  readonly violations: readonly GuardrailViolation[];

  constructor(violations: readonly GuardrailViolation[]) {
    const snapshot = violations.map((violation) => ({ ...violation }));
    super(`Konten diblokir guardrail: ${snapshot.map((violation) => violation.guardrail).join(', ')}.`);
    this.name = 'GuardrailError';
    this.violations = snapshot;
  }
}

function pass(): GuardrailResult {
  return { allowed: true, severity: 'low', reason: null };
}

function block(reason: string, severity: Severity): GuardrailResult {
  return { allowed: false, severity, reason };
}

function validateLimit(max: number): void {
  if (!Number.isFinite(max) || max < 0) {
    throw new RangeError('Batas panjang harus berupa angka finite non-negatif.');
  }
}

/** Rejects text longer than `max` characters. */
export function maxLength(max: number): Guardrail {
  validateLimit(max);
  return {
    name: 'max-length',
    check: ({ text }) => (text.length > max ? block(`Teks melebihi ${max} karakter.`, 'low') : pass()),
  };
}

/** Rejects text containing any forbidden term (case-insensitive). */
export function blockedTerms(terms: readonly string[]): Guardrail {
  if (!Array.isArray(terms) || terms.some((term) => typeof term !== 'string')) {
    throw new TypeError('Daftar istilah terlarang harus berupa array string.');
  }
  const normalized = [...new Set(terms.map((term) => term.trim().toLowerCase()).filter(Boolean))];
  return {
    name: 'blocked-terms',
    check: ({ text }) => {
      const lower = text.toLowerCase();
      const found = normalized.find((term) => lower.includes(term));
      return found === undefined ? pass() : block(`Teks memuat istilah terlarang "${found}".`, 'high');
    },
  };
}

const PII_PATTERNS: readonly { label: string; pattern: RegExp }[] = [
  { label: 'email', pattern: /[\w.+-]+@[\w-]+\.[\w.-]+/g },
  { label: 'telepon', pattern: /\+?\d[\d\s-]{8,}\d/g },
];

/** Detects common PII and optionally redacts it. */
export function piiRedaction(options: { redact?: boolean } = {}): Guardrail {
  if (typeof options.redact !== 'undefined' && typeof options.redact !== 'boolean') {
    throw new TypeError('Opsi redact harus boolean.');
  }
  return {
    name: 'pii',
    check: ({ text }) => {
      let masked = text;
      const labels: string[] = [];
      for (const { label, pattern } of PII_PATTERNS) {
        pattern.lastIndex = 0;
        if (pattern.test(text)) labels.push(label);
        if (options.redact === true) {
          pattern.lastIndex = 0;
          masked = masked.replace(pattern, `[${label}]`);
        }
      }
      if (labels.length === 0) return pass();
      const result: GuardrailResult = {
        allowed: options.redact === true,
        severity: 'medium',
        reason: `Terdeteksi PII: ${labels.join(', ')}.`,
      };
      if (options.redact === true) result.replacement = masked;
      return result;
    },
  };
}

/** Heuristic check for common prompt-injection phrases. */
export function promptInjection(): Guardrail {
  const patterns = [
    /ignore\s+(all|previous)\s+instructions/i,
    /system\s+prompt/i,
    /abaikan\s+(semua\s+)?instruksi/i,
  ];
  return {
    name: 'prompt-injection',
    check: ({ text }) =>
      patterns.some((pattern) => pattern.test(text))
        ? block('Terdeteksi pola prompt injection.', 'high')
        : pass(),
  };
}

function validateGuardrail(guardrail: Guardrail): void {
  if (!guardrail || typeof guardrail !== 'object' ||
    typeof guardrail.name !== 'string' || !guardrail.name.trim() ||
    typeof guardrail.check !== 'function') {
    throw new TypeError('Guardrail harus memiliki nama dan fungsi check yang valid.');
  }
}

function validateResult(result: GuardrailResult, name: string): void {
  if (!result || typeof result !== 'object' ||
    typeof result.allowed !== 'boolean' ||
    !severities.has(result.severity) ||
    (result.reason !== null && typeof result.reason !== 'string') ||
    (result.replacement !== undefined && typeof result.replacement !== 'string')) {
    throw new TypeError(`Guardrail "${name}" mengembalikan hasil yang tidak valid.`);
  }
}

export class GuardrailPipeline {
  private readonly guardrails = new Map<string, Guardrail>();

  use(guardrail: Guardrail): this {
    validateGuardrail(guardrail);
    if (this.guardrails.has(guardrail.name)) {
      throw new Error(`Guardrail "${guardrail.name}" sudah terdaftar.`);
    }
    this.guardrails.set(guardrail.name, guardrail);
    return this;
  }

  /** Removes a guardrail by name. */
  remove(name: string): boolean {
    return this.guardrails.delete(name);
  }

  has(name: string): boolean {
    return this.guardrails.has(name);
  }

  list(): string[] {
    return [...this.guardrails.keys()];
  }

  async evaluate(text: string, direction: GuardrailInput['direction'] = 'input'): Promise<GuardrailVerdict> {
    if (typeof text !== 'string') throw new TypeError('Teks yang diperiksa harus berupa string.');
    if (direction !== 'input' && direction !== 'output') throw new TypeError('Arah guardrail harus input atau output.');

    const violations: GuardrailViolation[] = [];
    let current = text;
    for (const guardrail of this.guardrails.values()) {
      const result = await guardrail.check({ text: current, direction });
      validateResult(result, guardrail.name);
      if (result.replacement !== undefined) current = result.replacement;
      if (!result.allowed) {
        violations.push({
          guardrail: guardrail.name,
          severity: result.severity,
          reason: result.reason ?? 'Ditolak guardrail.',
        });
      }
    }
    return { allowed: violations.length === 0, text: current, violations };
  }

  /** Returns the (possibly redacted) text or throws `GuardrailError`. */
  async assert(text: string, direction: GuardrailInput['direction'] = 'input'): Promise<string> {
    const verdict = await this.evaluate(text, direction);
    if (!verdict.allowed) throw new GuardrailError(verdict.violations);
    return verdict.text;
  }
}

export function createGuardrails(guardrails: readonly Guardrail[] = []): GuardrailPipeline {
  const pipeline = new GuardrailPipeline();
  for (const guardrail of guardrails) pipeline.use(guardrail);
  return pipeline;
}
