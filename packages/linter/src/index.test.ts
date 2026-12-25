import { describe, expect, it } from 'vitest';
import { Linter, noConsoleRule, noDebuggerRule } from './index.js';
describe('linter',()=>{
 it('reports configured rules with source locations',()=>{
  const linter=new Linter([noDebuggerRule,noConsoleRule]); const results=linter.lint({path:'src/app.ts',source:'debugger;\nconsole.log("x");'});
  expect(results.map(x=>x.rule)).toEqual(expect.arrayContaining(['no-debugger','no-console']));
  expect(results[0]?.line).toBeGreaterThan(0);
 });
 it('supports clean source without diagnostics',()=>{
  const linter=new Linter([noDebuggerRule]); expect(linter.lint({path:'a.ts',source:'const x = 1;'})).toEqual([]);
 });
});