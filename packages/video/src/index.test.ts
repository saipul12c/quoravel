import { describe, expect, it } from 'vitest';
import { estimateVideoBytes, fitVideoSize, formatTimecode, isPlayableType, parseTimecode, timecodeToSeconds, videoBitrateKbps } from './index.js';
describe('video utilities',()=>{
 it('parses and formats SMPTE timecodes',()=>{
  expect(parseTimecode('01:02:03:12')).toEqual({hours:1,minutes:2,seconds:3,frames:12});
  expect(parseTimecode('invalid')).toBeNull(); expect(formatTimecode(1,30)).toBe('00:00:01:00');
  expect(timecodeToSeconds({hours:0,minutes:0,seconds:1,frames:15},30)).toBe(1.5);
 });
 it('fits dimensions and estimates bitrate and file size',()=>{
  expect(fitVideoSize({width:1920,height:1080},{width:1280,height:720})).toEqual({width:1280,height:720});
  expect(videoBitrateKbps(1_000_000,10)).toBe(800); expect(estimateVideoBytes(10,800)).toBe(1_000_000);
  expect(isPlayableType('video/mp4')).toBe(true); expect(isPlayableType('text/plain')).toBe(false);
 });
});