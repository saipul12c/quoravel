import { describe, expect, it } from 'vitest';
import { InvoiceBuilder, addMoney, formatMoney, isOverdue, money, multiplyMoney } from './index.js';

describe('money arithmetic', () => {
  it('uses integer minor units and prevents mixed-currency arithmetic', () => {
    const price = money(12_500, 'IDR');
    expect(addMoney(price, money(2_500, 'IDR'))).toEqual({ amount: 15_000, currency: 'IDR' });
    expect(multiplyMoney(price, 3)).toEqual({ amount: 37_500, currency: 'IDR' });
    expect(() => money(1.5, 'USD')).toThrow();
    expect(() => addMoney(price, money(1, 'USD'))).toThrow();
    expect(() => multiplyMoney(price, -1)).toThrow();
    expect(formatMoney(money(12_500, 'USD'), 'en-US')).toContain('$125.00');
  });
});

describe('InvoiceBuilder', () => {
  it('builds totals and snapshots input money values', () => {
    const unitPrice = money(1_500, 'IDR');
    const builder = new InvoiceBuilder('inv-1', 'customer-1', 'IDR')
      .addLine('Item A', unitPrice, 2)
      .addLine('Item B', money(500, 'IDR'));
    (unitPrice as { amount: number }).amount = 99_999;
    const invoice = builder.build('2025-01-01T00:00:00.000Z');
    expect(invoice.total).toEqual({ amount: 3_500, currency: 'IDR' });
    (invoice.lines[0]!.unitPrice as { amount: number }).amount = 0;
    expect(builder.total()).toEqual({ amount: 3_500, currency: 'IDR' });
  });

  it('validates line currency, quantities, due dates, and overdue status', () => {
    const builder = new InvoiceBuilder('inv-2', 'customer-2', 'USD');
    expect(() => builder.addLine('bad', money(100, 'EUR'))).toThrow();
    expect(() => builder.addLine('bad quantity', money(100, 'USD'), 0)).toThrow();
    expect(() => builder.withDueDate('not-a-date')).toThrow();
    expect(() => builder.build()).toThrow('minimal memiliki satu baris');
    const invoice = builder.addLine('service', money(1_000, 'USD')).withDueDate('2025-01-01T00:00:00.000Z').build();
    expect(isOverdue(invoice, new Date('2025-01-02T00:00:00.000Z'))).toBe(true);
    expect(isOverdue({ ...invoice, status: 'paid' }, new Date('2025-01-02T00:00:00.000Z'))).toBe(false);
  });
});
