import { describe, expect, it } from 'vitest';
import { contrastRatio, meetsWcag, parseHexColor, relativeLuminance, visuallyHidden } from './index.js';

describe('accessibility helpers', () => {
  it('parses short and long hex colors and rejects malformed values', () => {
    expect(parseHexColor('#fff')).toEqual({ r: 255, g: 255, b: 255 });
    expect(parseHexColor('000000')).toEqual({ r: 0, g: 0, b: 0 });
    expect(parseHexColor('#ggg')).toBeUndefined();
  });
  it('calculates WCAG contrast and thresholds', () => {
    expect(contrastRatio('#000', '#fff')).toBeCloseTo(21, 5);
    expect(meetsWcag(4.5, 'AA')).toBe(true);
    expect(meetsWcag(4.49, 'AA')).toBe(false);
    expect(meetsWcag(7, 'AAA')).toBe(true);
    expect(relativeLuminance({ r: 255, g: 255, b: 255 })).toBeCloseTo(1, 5);
    expect(() => contrastRatio('red', '#fff')).toThrow();
  });
  it('exposes visually hidden styles without layout dimensions beyond one pixel', () => {
    expect(visuallyHidden.position).toBe('absolute');
    expect(visuallyHidden.width).toBe('1px');
    expect(visuallyHidden.clip).toContain('rect');
  });
});