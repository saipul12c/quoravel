import { describe, expect, it } from 'vitest';
import {
  batch,
  computed,
  createOwner,
  disposeOwner,
  effect,
  onCleanup,
  peek,
  runWithOwner,
  signal,
  untrack,
} from './signals.js';

describe('signals', () => {
  it('reads and writes values', () => {
    const count = signal(1);
    expect(count.value).toBe(1);
    count.value = 5;
    expect(count.value).toBe(5);
  });

  it('notifies effects until disposed', () => {
    const count = signal(0);
    const seen: number[] = [];
    const dispose = effect(() => seen.push(count.value));

    count.value = 1;
    count.value = 2;
    expect(seen).toEqual([0, 1, 2]);

    dispose();
    count.value = 3;
    expect(seen).toEqual([0, 1, 2]);
  });

  it('keeps computed lazy, cached and invalidated', () => {
    const base = signal(2);
    let runs = 0;
    const doubled = computed(() => {
      runs++;
      return base.value * 2;
    });

    expect(runs).toBe(0);
    expect(doubled.value).toBe(4);
    expect(doubled.value).toBe(4);
    expect(runs).toBe(1);

    base.value = 3;
    expect(runs).toBe(1);
    expect(doubled.value).toBe(6);
    expect(runs).toBe(2);
  });

  it('propagates computed changes to dependent effects', () => {
    const name = signal('a');
    const upper = computed(() => name.value.toUpperCase());
    const seen: string[] = [];
    effect(() => seen.push(upper.value));

    name.value = 'b';
    expect(seen).toEqual(['A', 'B']);
  });

  it('batches multiple writes into one effect run', () => {
    const a = signal(0);
    const b = signal(0);
    let runs = 0;
    effect(() => {
      runs++;
      void (a.value + b.value);
    });

    batch(() => {
      a.value = 1;
      b.value = 2;
    });

    expect(runs).toBe(2);
  });

  it('does not track inside untrack or peek', () => {
    const count = signal(0);
    let runs = 0;
    effect(() => {
      runs++;
      untrack(() => count.value);
      peek(count);
    });

    count.value = 1;
    expect(runs).toBe(1);
  });

  it('runs cleanups on re-run and dispose', () => {
    const count = signal(0);
    const cleaned: number[] = [];
    const dispose = effect(() => {
      const value = count.value;
      onCleanup(() => cleaned.push(value));
    });

    count.value = 1;
    dispose();
    expect(cleaned).toEqual([0, 1]);
  });

  it('disposes effects owned by an owner', () => {
    const owner = createOwner();
    const count = signal(0);
    let runs = 0;

    runWithOwner(owner, () => {
      effect(() => {
        runs++;
        void count.value;
      });
    });

    expect(runs).toBe(1);
    disposeOwner(owner);
    count.value = 1;
    expect(runs).toBe(1);
  });

  it('disposes computeds owned by an owner', () => {
    const owner = createOwner();
    const base = signal(1);
    let runs = 0;

    const doubled = runWithOwner(owner, () =>
      computed(() => {
        runs++;
        return base.value * 2;
      }),
    );

    expect(doubled.value).toBe(2);
    disposeOwner(owner);
    base.value = 2;
    expect(runs).toBe(1);
    expect(doubled.value).toBe(2);
  });
});
