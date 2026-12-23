import { describe, expect, it } from 'vitest';
import { applyTransforms, normalizeWhitespace, prependHeader, replaceAll, stripComments } from './index.js';
describe('source transforms',()=>{
 it('applies rules in order and reports changed rules',()=>{
  const result=applyTransforms({path:'a.ts',source:'const x = 1; // note\n\n\n'},[stripComments(),normalizeWhitespace(),prependHeader('// generated')]);
  expect(result.source).toContain('// generated'); expect(result.source).toContain('const x = 1;'); expect(result.changes.length).toBe(3);
 });
 it('does not alter comment markers inside strings',()=>{
  const result=applyTransforms({path:'x',source:'const url = "https://example.test"; // comment'},[replaceAll('example','demo'),stripComments()]);
  expect(result.source).toContain('https://demo.test'); expect(result.source).not.toContain('comment');
 });
});