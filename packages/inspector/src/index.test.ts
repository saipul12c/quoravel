import { describe, expect, it } from 'vitest';
import { describe as describeValue, inspect } from './index.js';
describe('inspector',()=>{
 it('describes common runtime values',()=>{
  expect(describeValue(null).kind).toBe('null'); expect(describeValue([1,2])).toMatchObject({kind:'array',size:2});
  expect(describeValue(new Map()).kind).toBe('map'); expect(describeValue(new Error('bad')).kind).toBe('error');
 });
 it('renders nested and circular structures safely',()=>{
  const value:Record<string,unknown>={name:'demo'}; value.self=value;
  expect(inspect(value)).toContain('demo'); expect(inspect(value)).toContain('[Circular]');
  expect(inspect({a:1,b:2},{maxEntries:1})).toContain('a');
 });
});