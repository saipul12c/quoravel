/**
 * @quoravel/billing
 *
 * Billing primitives: money values and invoice assembly. Amounts are
 * integer minor units (e.g. cents) so arithmetic never drifts through
 * floating point.
 */

export type CurrencyCode = 'IDR' | 'USD' | 'EUR' | 'SGD' | 'JPY';

export interface Money {
  /** Integer minor units, e.g. 150000 = Rp1.500,00. */
  readonly amount: number;
  readonly currency: CurrencyCode;
}

export type InvoiceStatus = 'draft' | 'open' | 'paid' | 'void' | 'overdue';

export interface InvoiceLine {
  readonly description: string;
  readonly quantity: number;
  readonly unitPrice: Money;
}

export interface Invoice {
  readonly id: string;
  readonly customerId: string;
  readonly status: InvoiceStatus;
  readonly lines: readonly InvoiceLine[];
  readonly total: Money;
  readonly issuedAt: string;
  readonly dueAt?: string;
}

export function money(amount: number, currency: CurrencyCode): Money {
  if (!Number.isInteger(amount)) throw new Error('Jumlah uang harus berupa minor unit bilangan bulat.');
  return { amount, currency };
}

export function addMoney(a: Money, b: Money): Money {
  assertSameCurrency(a, b);
  return money(a.amount + b.amount, a.currency);
}

export function multiplyMoney(value: Money, quantity: number): Money {
  if (!Number.isInteger(quantity) || quantity < 0) throw new Error('Kuantitas harus bilangan bulat non-negatif.');
  return money(value.amount * quantity, value.currency);
}

export function formatMoney(value: Money, locale = 'id-ID'): string {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: value.currency,
    minimumFractionDigits: 0,
  }).format(value.amount / 100);
}

function assertSameCurrency(a: Money, b: Money): void {
  if (a.currency !== b.currency) throw new Error(`Mata uang berbeda: ${a.currency} vs ${b.currency}.`);
}

export class InvoiceBuilder {
  private readonly lines: InvoiceLine[] = [];
  private status: InvoiceStatus = 'draft';
  private dueAt: string | undefined;

  constructor(
    private readonly id: string,
    private readonly customerId: string,
    private readonly currency: CurrencyCode,
  ) {}

  addLine(description: string, unitPrice: Money, quantity = 1): this {
    if (unitPrice.currency !== this.currency) throw new Error(`Baris invoice harus memakai ${this.currency}.`);
    if (!Number.isInteger(quantity) || quantity <= 0) throw new Error('Kuantitas baris harus bilangan bulat positif.');
    this.lines.push({ description, quantity, unitPrice: { ...unitPrice } });
    return this;
  }

  withStatus(status: InvoiceStatus): this {
    this.status = status;
    return this;
  }

  withDueDate(isoDate: string): this {
    if (Number.isNaN(new Date(isoDate).getTime())) throw new Error(`Tanggal jatuh tempo tidak valid: "${isoDate}".`);
    this.dueAt = isoDate;
    return this;
  }

  total(): Money {
    return money(
      this.lines.reduce((sum, line) => sum + line.unitPrice.amount * line.quantity, 0),
      this.currency,
    );
  }

  build(issuedAt = new Date().toISOString()): Invoice {
    if (this.lines.length === 0) throw new Error('Invoice minimal memiliki satu baris.');
    const base: Invoice = {
      id: this.id,
      customerId: this.customerId,
      status: this.status,
      lines: this.lines.map((line) => ({ ...line, unitPrice: { ...line.unitPrice } })),
      total: this.total(),
      issuedAt,
    };
    const dueAt = this.dueAt;
    return dueAt === undefined ? base : { ...base, dueAt };
  }
}

export function isOverdue(invoice: Invoice, now = new Date()): boolean {
  if (invoice.dueAt === undefined) return false;
  if (invoice.status === 'paid' || invoice.status === 'void') return false;
  return new Date(invoice.dueAt).getTime() < now.getTime();
}
