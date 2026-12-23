import { describe, expect, it } from 'vitest';
import { parseManifest, validateManifest, isApplicationManifest } from './index.js';
describe('application manifest',()=>{
 it('validates required fields and list values',()=>{
  expect(validateManifest({name:'app',version:'1.0.0',providers:['db']}).valid).toBe(true);
  expect(validateManifest({name:'',version:1,modules:['']}).valid).toBe(false);
  expect(isApplicationManifest({name:'app',version:'1'})).toBe(true);
 });
 it('parses valid manifests and rejects invalid input',()=>{
  expect(parseManifest({name:'app',version:'1'}).name).toBe('app');
  expect(()=>parseManifest(null)).toThrow('Manifest tidak valid');
 });
});