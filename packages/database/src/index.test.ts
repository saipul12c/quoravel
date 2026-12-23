import { describe, expect, it, vi } from 'vitest';
import { DatabaseManager } from './index.js';
describe('DatabaseManager',()=>{
 it('caches concurrent connections from a registered driver factory',async()=>{
  const driver={query:vi.fn(),execute:vi.fn(),close:vi.fn()};
  const factory=vi.fn(async()=>driver);
  const manager=new DatabaseManager({connections:{default:{driver:'mock'}}}).registerDriver('mock',factory as never);
  const [a,b]=await Promise.all([manager.connect(),manager.connect()]);
  expect(a).toBe(driver); expect(b).toBe(driver); expect(factory).toHaveBeenCalledOnce(); expect(manager.connection()).toBe(driver);
 });
 it('reports missing connections and closes cached drivers on reconfiguration',async()=>{
  const close=vi.fn(); const driver={query:vi.fn(),execute:vi.fn(),close};
  const manager=new DatabaseManager({connections:{main:{driver:'mock'}}}).registerDriver('mock',()=>driver as never);
  await expect(manager.connect('missing')).rejects.toThrow('tidak dikonfigurasi');
  await manager.connect('main'); await manager.configure('main',{driver:'mock'});
  expect(close).toHaveBeenCalledOnce(); expect(manager.has('main')).toBe(true);
 });
});