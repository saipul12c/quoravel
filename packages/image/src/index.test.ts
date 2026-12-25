import { describe, expect, it } from 'vitest';
import { detectMimeType, fit, parseDimensions } from './index.js';
describe('image helpers',()=>{
 it('detects MIME signatures and rejects unknown data',()=>{
  expect(detectMimeType(new Uint8Array([0x89,0x50,0x4e,0x47]))).toBe('image/png');
  expect(detectMimeType(new Uint8Array([1,2,3]))).toBe('application/octet-stream');
 });
 it('parses PNG dimensions and computes contain/cover sizing',()=>{
  const png=new Uint8Array(24); png.set([0x89,0x50,0x4e,0x47]); const view=new DataView(png.buffer); view.setUint32(16,800); view.setUint32(20,600);
  expect(parseDimensions(png)).toEqual({width:800,height:600});
  expect(fit({width:400,height:200},{width:100,height:100},'contain')).toEqual({width:100,height:50});
  expect(fit({width:400,height:200},{width:100,height:100},'cover')).toEqual({width:200,height:100});
 });
});