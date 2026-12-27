import { describe, expect, it } from 'vitest';
import { blockedTerms, maxLength, piiRedaction } from './index.js';
describe('guardrail primitives',()=>{
 it('blocks forbidden terms and overlong input',async()=>{
  expect((await blockedTerms(['secret']).check({text:'SECRET here',direction:'input'})).allowed).toBe(false);
  expect((await maxLength(3).check({text:'long',direction:'input'})).allowed).toBe(false);
  expect((await maxLength(3).check({text:'ok',direction:'output'})).allowed).toBe(true);
 });
 it('detects and redacts common PII',async()=>{
  const result=await piiRedaction({redact:true}).check({text:'Contact a@example.com',direction:'input'});
  expect(result.allowed).toBe(true); expect(result.replacement).toContain('[email]');
 });
});