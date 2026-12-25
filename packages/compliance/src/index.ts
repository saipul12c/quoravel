/**
 * @quoravel/compliance
 *
 * Utilitas kepatuhan: klasifikasi data, retensi, redaksi PII, dan buku
 * persetujuan (consent ledger).
 */

export type ComplianceFramework = 'gdpr' | 'ccpa' | 'hipaa' | 'pci-dss' | 'soc2';

export type DataClassification = 'public' | 'internal' | 'confidential' | 'restricted';

export type RedactionKind = 'email' | 'phone' | 'card';

export interface RetentionRule {
  readonly classification: DataClassification;
  readonly retainDays: number;
}

export interface ConsentRecord {
  readonly subjectId: string;
  readonly purpose: string;
  readonly granted: boolean;
  readonly updatedAt: string;
}

const CLASSIFICATION_ORDER: readonly DataClassification[] = ['public', 'internal', 'confidential', 'restricted'];

const REDACTION_PATTERNS: Record<RedactionKind, RegExp> = {
  email: /([\w.+-]+)@([\w-]+\.[\w.-]+)/g,
  card: /\b\d{4}[\s-]?\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g,
  phone: /\+?\d[\d\s-]{7,}\d/g,
};

export function isSensitive(classification: DataClassification): boolean {
  return classification === 'confidential' || classification === 'restricted';
}

export function highestClassification(values: readonly DataClassification[]): DataClassification {
  let highest: DataClassification = 'public';
  for (const value of values) {
    if (CLASSIFICATION_ORDER.indexOf(value) > CLASSIFICATION_ORDER.indexOf(highest)) highest = value;
  }
  return highest;
}

/** Framework yang mewajibkan penghapusan data atas permintaan subjek. */
export function requiresErasure(framework: ComplianceFramework): boolean {
  return framework === 'gdpr' || framework === 'ccpa';
}

export function isExpired(createdAt: string, rule: RetentionRule, now = new Date()): boolean {
  const created = new Date(createdAt).getTime();
  if (Number.isNaN(created)) throw new Error(`Tanggal tidak valid: "${createdAt}".`);
  return now.getTime() - created > rule.retainDays * 86_400_000;
}

export function redact(text: string, kinds: readonly RedactionKind[] = ['email', 'card', 'phone']): string {
  let output = text;
  for (const kind of kinds) {
    output = output.replace(REDACTION_PATTERNS[kind], `[redacted:${kind}]`);
  }
  return output;
}

export class ConsentLedger {
  private readonly records: ConsentRecord[] = [];

  grant(subjectId: string, purpose: string, at = new Date()): ConsentRecord {
    return this.record(subjectId, purpose, true, at);
  }

  revoke(subjectId: string, purpose: string, at = new Date()): ConsentRecord {
    return this.record(subjectId, purpose, false, at);
  }

  has(subjectId: string, purpose: string): boolean {
    return this.latest(subjectId, purpose)?.granted ?? false;
  }

  history(subjectId: string): ConsentRecord[] {
    return this.records.filter((record) => record.subjectId === subjectId).map((record) => ({ ...record }));
  }

  private latest(subjectId: string, purpose: string): ConsentRecord | undefined {
    for (let index = this.records.length - 1; index >= 0; index -= 1) {
      const record = this.records[index];
      if (record !== undefined && record.subjectId === subjectId && record.purpose === purpose) return record;
    }
    return undefined;
  }

  private record(subjectId: string, purpose: string, granted: boolean, at: Date): ConsentRecord {
    if (!subjectId.trim() || !purpose.trim()) throw new Error('Subject dan purpose consent wajib diisi.');
    const entry: ConsentRecord = { subjectId, purpose, granted, updatedAt: at.toISOString() };
    this.records.push(entry);
    return { ...entry };
  }
}
