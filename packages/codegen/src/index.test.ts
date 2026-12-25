import { describe, expect, it } from 'vitest';
import { CodeBuilder, generateFiles, generateInterface, generateTypeAlias, generateUnion } from './index.js';
describe('code generation',()=>{
 it('generates interfaces, aliases and unions with options',()=>{
  const spec={name:'User',fields:[{name:'id',type:'string' as const,doc:'Unique id'},{name:'email',type:'string' as const,optional:true}]};
  expect(generateInterface(spec)).toContain('export interface User');
  expect(generateInterface(spec,{indent:'\t'})).toContain('\temail?: string;');
  expect(generateTypeAlias('Role',[{name:'name',type:'string'}])).toContain('export type Role');
  expect(generateUnion('Status',['ready','done'],{quote:'"'})).toContain('"ready" | "done"');
  expect(generateUnion('Empty',[])).toContain('never');
  expect(generateFiles([spec])[0]?.path).toBe('User.ts');
 });
 it('builds nested blocks with indentation',()=>{
  const builder=new CodeBuilder().block('interface A',b=>b.line('id: string;'));
  expect(builder.toString()).toBe('interface A {\n  id: string;\n}\n');
 });
});