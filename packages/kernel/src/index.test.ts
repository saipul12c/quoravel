import { describe, expect, it } from 'vitest';
import { Kernel, KERNEL_HOOKS } from './index.js';
describe('Kernel',()=>{
 it('bootstraps once and exposes lifecycle phases',async()=>{
  const kernel=new Kernel({loadEnvironment:false}); await Promise.all([kernel.bootstrap(),kernel.bootstrap()]);
  expect(kernel.currentPhase).toBe('running'); expect(kernel.isRunning).toBe(true);
  expect(KERNEL_HOOKS.booted).toBe('app.booted'); await kernel.terminate(); expect(kernel.currentPhase).toBe('terminated');
 });
 it('rejects provider registration after bootstrap',async()=>{
  const kernel=new Kernel({loadEnvironment:false}); await kernel.bootstrap();
  expect(()=>kernel.register({} as never)).toThrow('sebelum bootstrap');
 });
});