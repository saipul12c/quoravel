import { describe, expect, it } from 'vitest';
import { decibelsToGain, describeAudio, encodeWav, gainToDecibels, mix, normalize, peak } from './index.js';
describe('audio utilities',()=>{
 it('normalizes and mixes samples without mutating inputs',()=>{
  const source=new Float32Array([0.5,-1,0.25]); const normalized=normalize(source);
  expect([...normalized]).toEqual([0.5,-1,0.25]); expect(peak(source)).toBe(1);
  expect([...mix(new Float32Array([1,0]),new Float32Array([0,1]),0.5)]).toEqual([0.5,0.5]);
  expect(normalize(new Float32Array([0,0])).length).toBe(2);
 });
 it('converts gain and encodes a valid PCM WAV header',()=>{
  expect(decibelsToGain(0)).toBe(1); expect(gainToDecibels(1)).toBe(0);
  expect(gainToDecibels(0)).toBe(Number.NEGATIVE_INFINITY);
  expect(describeAudio(new Float32Array(48000),48000)).toMatchObject({sampleRate:48000,channels:1,duration:1});
  const wav=encodeWav(new Float32Array([0,1,-1]),44100); expect(new TextDecoder().decode(wav.slice(0,4))).toBe('RIFF');
  expect(wav.length).toBe(50);
 });
});