import { describe, expect, it } from 'vitest';
import { buildBarRects, buildLinePath, extent, innerSize, niceTicks, scaleLinear } from './index.js';
describe('chart geometry',()=>{
 it('maps and inverts linear scales including zero spans',()=>{
  const scale=scaleLinear([0,10],[0,100]); expect(scale(5)).toBe(50); expect(scale.invert(50)).toBe(5);
  expect(scaleLinear([2,2],[10,20])(9)).toBe(10);
  expect(extent([])).toEqual([0,1]); expect(extent([4,4])).toEqual([4,5]);
 });
 it('builds ticks, paths and bar geometry',()=>{
  expect(niceTicks(0,10,5)).toEqual([0,2,4,6,8,10]);
  expect(niceTicks(5,1)).toEqual([]);
  expect(buildLinePath([{x:0,y:1},{x:2,y:3}])).toBe('M 0 1 L 2 3');
  expect(buildLinePath([])).toBe('');
  const area={width:100,height:80,padding:{top:5,right:5,bottom:5,left:5}};
  expect(innerSize(area)).toEqual({width:90,height:70});
  expect(buildBarRects([0,10],area)).toHaveLength(2);
 });
});