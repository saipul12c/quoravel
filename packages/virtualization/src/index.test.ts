import { describe, expect, it } from 'vitest';
import { Virtualizer, computeVirtualWindow } from './index.js';
describe('virtualization',()=>{
 it('calculates fixed-size visible windows with overscan',()=>{
  const window=computeVirtualWindow({itemCount:100,itemSize:20,viewportSize:100,scrollOffset:200,overscan:1});
  expect(window.totalSize).toBe(2000); expect(window.offset).toBe(200); expect(window.items[0]?.index).toBe(9);
  expect(window.items.length).toBeGreaterThan(5);
 });
 it('supports variable sizes, empty lists and updates',()=>{
  expect(computeVirtualWindow({itemCount:0,itemSize:10,viewportSize:100}).items).toEqual([]);
  const virtualizer=new Virtualizer({itemCount:3,itemSize:i=>i+10,viewportSize:15});
  expect(virtualizer.window.totalSize).toBe(33); virtualizer.update({scrollOffset:15}); expect(virtualizer.window.offset).toBe(15);
 });
});