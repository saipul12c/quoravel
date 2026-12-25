import { describe, expect, it } from 'vitest';
import { Diagnostics } from './index.js';
describe('Diagnostics',()=>{
 it('records levels with bounded capacity and defensive snapshots',()=>{
  let now=0; const diagnostics=new Diagnostics({now:()=>now++,capacity:2});
  diagnostics.info('one',{nested:'a'}); diagnostics.warn('two'); diagnostics.error('three');
  expect(diagnostics.entriesFor()).toHaveLength(2); expect(diagnostics.report().counts.error).toBe(1);
  const snapshot=diagnostics.entriesFor(); snapshot[0]!.context.nested='changed';
  expect(diagnostics.entriesFor()[0]!.context.nested).not.toBe('changed');
 });
 it('tracks named timers and clears all state',()=>{
  let now=0; const diagnostics=new Diagnostics({now:()=>now}); diagnostics.time('db'); now=15;
  expect(diagnostics.timeEnd('db')).toBe(15); expect(diagnostics.timeEnd('db')).toBeUndefined();
  expect(diagnostics.report().timers[0]).toEqual({label:'db',durationMs:15});
  diagnostics.clear(); expect(diagnostics.report().entries).toEqual([]);
 });
});