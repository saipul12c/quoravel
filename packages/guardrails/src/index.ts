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

export class GuardrailError extends Error {
  constructor(readonly violations: readonly GuardrailViolation[]) {
    super(`Konten diblokir guardrail: ${violations.map((violation) => violation.guardrail).join(', ')}.`);
    this.name = 'GuardrailError';
  }
}

function pass(): GuardrailResult {
  return { allowed: true, severity: 'low', reason: null };
}

function block(reason: string, severity: Severity): GuardrailResult {
  return { allowed: false, severity, reason };
}

/** Rejects text longer than `max` characters. */
export function maxLength(max: number): Guardrail {
  return {
    name: 'max-length',
    check: ({ text }) => (text.length > max ? block(`Teks melebihi ${max} karakter.`, 'low') : pass()),
  };
}

/** Rejects text containing any forbidden term (case-insensitive). */
export function blockedTerms(terms: readonly string[]): Guardrail {
  const normalized = terms.map((term) => term.toLowerCase()).filter((term) => term.length > 0);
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
    /ignore (all|previous) instructions/i,
    /system prompt/i,
    /abaikan (semua )?instruksi/i,
  ];
  return {
    name: 'prompt-injection',
    check: ({ text }) =>
      patterns.some((pattern) => pattern.test(text))
        ? block('Terdeteksi pola prompt injection.', 'high')
        : pass(),
  };
}

export class GuardrailPipeline {
  private readonly guardrails: Guardrail[] = [];

  use(guardrail: Guardrail): this {
    this.guardrails.push(guardrail);
    return this;
  }

  async evaluate(text: string, direction: GuardrailInput['direction'] = 'input'): Promise<GuardrailVerdict> {
    const violations: GuardrailViolation[] = [];
    let current = text;
    for (const guardrail of this.guardrails) {
      const result = await guardrail.check({ text: current, direction });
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
