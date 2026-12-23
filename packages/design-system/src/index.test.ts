import { describe, expect, it } from 'vitest';
import { createDesignSystem, defaultTokens } from './index.js';
describe('design system',()=>{
 it('exposes CSS variables and token lookup',()=>{
  const system=createDesignSystem({tokens:defaultTokens});
  expect(system.token('color','primary')).toBe('#2563eb');
  expect(system.cssVar('fontSize','headingLarge')).toBe('--qv-font-size-heading-large');
  expect(system.cssVariables()['--qv-color-primary']).toBe('#2563eb');
  expect(system.spacing(3)).toBe(12);
 });
 it('merges overrides without mutating the base token set',()=>{
  const system=createDesignSystem({tokens:defaultTokens}).merge({color:{primary:'#000'},space:{base:8}});
  expect(system.token('color','primary')).toBe('#000'); expect(system.spacing(2)).toBe(16);
  expect(defaultTokens.color.primary).toBe('#2563eb');
 });
});