import { describe, expect, it } from 'vitest';
import { Tree, diff, normalizePath, runSchematic } from './index.js';
describe('schematics tree',()=>{
 it('normalizes paths and reports create/update/delete changes',()=>{
  expect(normalizePath('./a\\b')).toBe('a/b');
  const before=new Tree([{path:'a.txt',content:'old'},{path:'gone',content:'x'}]);
  const after=new Tree([{path:'a.txt',content:'new'},{path:'new',content:'x'}]);
  expect(diff(before,after)).toEqual(expect.arrayContaining([{kind:'update',path:'a.txt'},{kind:'create',path:'new'},{kind:'delete',path:'gone'}]));
 });
 it('runs rules on a copy and collects logs',()=>{
  const result=runSchematic([{path:'a',content:'one'}],[(tree,ctx)=>{tree.write('a','two').write('b','three');ctx.log('updated');}],'project');
  expect(result.tree.get('a')).toBe('two'); expect(result.changes).toHaveLength(2); expect(result.logs).toEqual(['updated']);
 });
});