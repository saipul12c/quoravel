import { describe, expect, it, vi } from 'vitest';
import { Telemetry } from './index.js';
describe('Telemetry',()=>{
 it('records metrics and summarizes histograms',()=>{
  const onRecord=vi.fn(); const telemetry=new Telemetry({now:()=>5,onRecord,capacity:3});
  telemetry.counter('requests'); telemetry.gauge('queue',4); telemetry.histogram('latency',10); telemetry.histogram('latency',20);
  expect(telemetry.summarize('latency')).toMatchObject({count:2,sum:30,min:10,max:20,mean:15});
  expect(telemetry.gaugeValue('queue')).toBe(4); expect(telemetry.snapshot()).toHaveLength(3); expect(onRecord).toHaveBeenCalledTimes(4);
 });
 it('resets and isolates metric attribute snapshots',()=>{
  const telemetry=new Telemetry(); telemetry.counter('x',1,{region:'id'});
  const snapshot=telemetry.snapshot(); snapshot[0]!.attributes.region='changed';
  expect(telemetry.snapshot()[0]?.attributes.region).toBe('id'); telemetry.reset(); expect(telemetry.snapshot()).toEqual([]);
 });
});