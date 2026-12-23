import { describe, expect, it } from 'vitest';
import { tokenize, compileExpression } from './index.js';
describe('expression compiler',()=>{
 it('tokenizes expressions and respects operator precedence',()=>{
  const tokens=tokenize('2 + value * 3'); expect(tokens[0]).toMatchObject({kind:'number',value:'2'});
  const result=compileExpression('2 + value * 3'); expect(result.diagnostics).toEqual([]);
  expect(result.ast).toMatchObject({kind:'binary',operator:'+',right:{kind:'binary',operator:'*'}});
 });
 it('returns diagnostics for malformed expressions',()=>{
  expect(compileExpression('2 +').ast).toBeNull();
  expect(compileExpression('(2 * 3').diagnostics.length).toBeGreaterThan(0);
 });
});