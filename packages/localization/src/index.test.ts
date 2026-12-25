import { describe, expect, it } from 'vitest';
import { createLocalizer } from './index.js';
describe('localization',()=>{
 it('formats Indonesian numbers, currency, dates and lists',()=>{
  const localizer=createLocalizer({locale:'id-ID',timeZone:'UTC'});
  expect(localizer.number(1234.5)).toContain('1.234');
  expect(localizer.currency(10000,'IDR')).toContain('Rp');
  expect(localizer.date(new Date('2025-01-01T00:00:00Z'))).toContain('2025');
  expect(localizer.list(['apel','jeruk'])).toContain('apel');
 });
 it('formats relative time and plural categories',()=>{
  const localizer=createLocalizer({locale:'en'});
  expect(localizer.relativeTime(-1,'day')).toContain('day');
  expect(localizer.plural(1)).toBe('one'); expect(localizer.plural(2)).toBe('other');
 });
});