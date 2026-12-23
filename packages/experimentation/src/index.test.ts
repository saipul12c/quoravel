import { describe, expect, it, vi } from 'vitest';
import { Experimentation, hashString } from './index.js';
describe('Experimentation',()=>{
 it('assigns subjects deterministically and tracks exposures',()=>{
  const onExposure=vi.fn(); const experiment=new Experimentation({now:()=>10,onExposure});
  experiment.define({key:'checkout',variants:[{name:'A'},{name:'B'}]});
  const first=experiment.assign('checkout','user-1'); const again=experiment.assign('checkout','user-1');
  expect(first?.variant).toBe(again?.variant); expect(experiment.variant('checkout','user-1')).toBe(first?.variant);
  expect(experiment.results('checkout')).toBeDefined(); expect(onExposure).toHaveBeenCalledTimes(2);
  expect(hashString('stable')).toBe(hashString('stable'));
 });
 it('does not assign disabled or unknown experiments and validates variants',()=>{
  const experiment=new Experimentation(); experiment.define({key:'off',enabled:false,variants:[{name:'A'}]});
  expect(experiment.assign('off','u')).toBeUndefined(); expect(experiment.assign('missing','u')).toBeUndefined();
  expect(()=>experiment.define({key:'empty',variants:[]})).toThrow();
 });
});