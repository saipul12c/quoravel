import { describe, expect, it } from 'vitest';
import { Spring, clamp, cssKeyframes, easings, inverseLerp, lerp, sampleKeyframes } from './index.js';
describe('animation math', () => {
  it('clamps and interpolates normalized values', () => {
    expect(clamp(2)).toBe(1);
    expect(clamp(-1)).toBe(0);
    expect(lerp(10, 20, 0.5)).toBe(15);
    expect(inverseLerp(0, 10, 5)).toBe(0.5);
    expect(inverseLerp(1, 1, 5)).toBe(0);
    expect(easings.easeInCubic(0.5)).toBe(0.125);
  });
  it('samples keyframes and generates deterministic CSS', () => {
    const frames = [{ offset: 0, value: 0 }, { offset: 1, value: 100 }];
    expect(sampleKeyframes(frames, 0.5)).toBe(50);
    expect(sampleKeyframes([], 0.5)).toBe(0);
    expect(cssKeyframes('fade', [{ offset: 1, declarations: { opacity: 1 } }, { offset: 0, declarations: { opacity: 0 } }])).toContain('0%');
  });
  it('advances spring simulation toward its target', () => {
    const spring = new Spring(0, 10);
    let state = spring.step(1 / 60);
    for (let i = 0; i < 120; i += 1) state = spring.step(1 / 60);
    expect(state.value).toBeGreaterThan(0);
    expect(state.value).toBeLessThanOrEqual(10.1);
  });
});