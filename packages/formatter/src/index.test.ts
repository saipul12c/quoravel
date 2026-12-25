import { describe, expect, it } from 'vitest';
import { format, normalizeLineEndings, reindent } from './index.js';
describe('formatter',()=>{
 it('normalizes line endings, indentation and trailing whitespace',()=>{
  expect(normalizeLineEndings('a\r\nb','\n')).toBe('a\nb');
  expect(reindent('if (x) {\nfoo();\n}',{indentSize:2})).toBe('if (x) {\n  foo();\n}');
  const result=format('if (x) {\r\nfoo();   \r\n}\r\n');
  expect(result.code).toBe('if (x) {\n  foo();\n}\n'); expect(result.changedLines).toBeGreaterThan(0);
 });
 it('supports tabs and disabling final newline',()=>{
  const result=format('a {\nb();\n}',{useTabs:true,finalNewline:false});
  expect(result.code).toContain('\tb();'); expect(result.code.endsWith('\n')).toBe(false);
 });
});