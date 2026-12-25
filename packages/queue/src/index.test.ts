import { describe, expect, it } from 'vitest';
import { createQueue, MemoryQueueDriver } from './index.js';
import type { QueueDriver, QueuedJob } from './index.js';

describe('Queue retryFailed', () => {
  it('preserves failed jobs when the driver rejects a retry push', async () => {
    class FlakyDriver implements QueueDriver {
      readonly inner = new MemoryQueueDriver();
      failNextPush = false;

      push(job: QueuedJob): void {
        if (this.failNextPush) {
          this.failNextPush = false;
          throw new Error('temporary driver failure');
        }
        this.inner.push(job);
      }

      pop(): QueuedJob | undefined { return this.inner.pop(); }
      size(): number { return this.inner.size(); }
      clear(): void { this.inner.clear(); }
    }

    const driver = new FlakyDriver();
    const queue = createQueue(driver, { retryDelayMs: 0 });
    let attempts = 0;
    queue.register('recoverable', async () => {
      attempts++;
      if (attempts === 1) throw new Error('handler failure');
    });

    await queue.push('recoverable', { id: 1 }, { maxAttempts: 1 });
    await queue.process();
    expect(queue.failedJobs()).toHaveLength(1);

    driver.failNextPush = true;
    await expect(queue.retryFailed()).rejects.toThrow('temporary driver failure');
    expect(queue.failedJobs()).toHaveLength(1);

    expect(await queue.retryFailed()).toBe(1);
    expect(await queue.process()).toBe(1);
    expect(attempts).toBe(2);
    expect(queue.failedJobs()).toHaveLength(0);
  });

  it('starts a fresh attempt cycle when manually retrying a failed job', async () => {
    const queue = createQueue(undefined, { retryDelayMs: 0 });
    let attempts = 0;
    queue.register('unstable', async (_data, job) => {
      attempts += 1;
      if (attempts === 1) throw new Error('first cycle failed');
      expect(job.attempts).toBe(1);
    });

    await queue.push('unstable', { value: 1 }, { maxAttempts: 1 });
    expect(await queue.process()).toBe(1);
    expect(attempts).toBe(1);
    expect(queue.failedJobs()).toHaveLength(1);

    expect(await queue.retryFailed()).toBe(1);
    expect(queue.failedJobs()).toHaveLength(0);
    expect(await queue.process()).toBe(1);
    expect(attempts).toBe(2);
    expect(queue.failedJobs()).toHaveLength(0);
  });

  it('keeps a job failed when an automatic retry cannot be scheduled', async () => {
    class FlakyDriver implements QueueDriver {
      readonly inner = new MemoryQueueDriver();
      failNextPush = false;

      push(job: QueuedJob): void {
        if (this.failNextPush) {
          this.failNextPush = false;
          throw new Error('temporary retry scheduling failure');
        }
        this.inner.push(job);
      }

      pop(): QueuedJob | undefined { return this.inner.pop(); }
      size(): number { return this.inner.size(); }
      clear(): void { this.inner.clear(); }
    }

    const driver = new FlakyDriver();
    const queue = createQueue(driver, { retryDelayMs: 0 });
    let attempts = 0;
    queue.register('unstable', async () => {
      attempts++;
      throw new Error('handler failure');
    });

    await queue.push('unstable', { id: 2 }, { maxAttempts: 2 });
    driver.failNextPush = true;
    expect(await queue.process()).toBe(1);
    expect(attempts).toBe(1);
    expect(queue.failedJobs()).toHaveLength(1);
    expect(queue.failedJobs()[0]?.job.attempts).toBe(1);
    expect(queue.failedJobs()[0]?.error).toBeInstanceOf(AggregateError);

    queue.register('unstable', async () => { attempts++; });
    expect(await queue.retryFailed()).toBe(1);
    expect(await queue.process()).toBe(1);
    expect(attempts).toBe(2);
    expect(queue.failedJobs()).toHaveLength(0);
  });

  it('keeps jobs failed when the manually retried attempt cycle fails again', async () => {
    const queue = createQueue(undefined, { retryDelayMs: 0 });
    queue.register('always-fails', async () => { throw new Error('still failing'); });
    await queue.push('always-fails', null, { maxAttempts: 1 });
    await queue.process();

    expect(await queue.retryFailed()).toBe(1);
    await queue.process();
    expect(queue.failedJobs()).toHaveLength(1);
    expect(queue.failedJobs()[0]?.job.attempts).toBe(1);
  });
});

describe('Queue input validation', () => {
  it('rejects invalid retry and delay configuration', async () => {
    expect(() => createQueue(undefined, { retryDelayMs: -1 })).toThrow('retryDelayMs');
    const queue = createQueue();
    await expect(queue.push('job', {}, { delayMs: -1 })).rejects.toThrow('delayMs');
    await expect(queue.push('job', {}, { maxAttempts: 0 })).rejects.toThrow('maxAttempts');
    await expect(queue.push('job', {}, { maxAttempts: 1.5 })).rejects.toThrow('maxAttempts');
  });

  it('rejects invalid process limits and empty job names', async () => {
    const queue = createQueue();
    await expect(queue.push('  ', {})).rejects.toThrow('Nama job');
    await expect(queue.process(-1)).rejects.toThrow('limit');
    await expect(queue.process(Number.NaN)).rejects.toThrow('limit');
    expect(await queue.process(0)).toBe(0);
  });
});


describe('Queue payload isolation', () => {
  it('preserves prototype-sensitive JSON keys as own data properties', async () => {
    const queue = createQueue();
    const input = JSON.parse('{"__proto__":{"isAdmin":true},"constructor":{"prototype":{"polluted":true}}}') as Record<string, unknown>;
    let received: unknown;
    queue.register('payload', (data) => { received = data; });

    await queue.push('payload', input);
    expect(await queue.process()).toBe(1);

    const payload = received as Record<string, unknown>;
    expect(Object.hasOwn(payload, '__proto__')).toBe(true);
    expect(payload['__proto__']).toEqual({ isAdmin: true });
    expect(Object.getPrototypeOf(payload)).toBe(Object.prototype);
    expect(({} as { isAdmin?: boolean }).isAdmin).toBeUndefined();
    expect(({} as { polluted?: boolean }).polluted).toBeUndefined();
  });

  it('generates distinct IDs for jobs queued in the same clock tick', async () => {
    const queue = createQueue(undefined, { clock: () => 100 });
    const first = await queue.push('job', {});
    const second = await queue.push('job', {});
    expect(first).not.toBe(second);
  });
});


describe('Queue processing resilience', () => {
  it('can be called repeatedly after the driver temporarily rejects pop()', async () => {
    class FlakyPopDriver implements QueueDriver {
      readonly inner = new MemoryQueueDriver();
      failNextPop = true;

      push(job: QueuedJob): void { this.inner.push(job); }
      pop(): QueuedJob | undefined {
        if (this.failNextPop) {
          this.failNextPop = false;
          throw new Error('temporary pop failure');
        }
        return this.inner.pop();
      }
      size(): number { return this.inner.size(); }
      clear(): void { this.inner.clear(); }
    }

    const driver = new FlakyPopDriver();
    const queue = createQueue(driver);
    let handled = 0;
    queue.register('repeatable', () => { handled++; });
    await queue.push('repeatable', { value: 1 });

    await expect(queue.process()).rejects.toThrow('temporary pop failure');
    expect(await queue.size()).toBe(1);
    expect(await queue.process()).toBe(1);
    expect(await queue.process()).toBe(0);
    expect(handled).toBe(1);
  });

  it('does not process the same in-memory job twice across concurrent process calls', async () => {
    const queue = createQueue();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    let started = 0;
    let completed = 0;
    queue.register('parallel', async () => {
      started++;
      await gate;
      completed++;
    });

    await queue.push('parallel', { value: 1 });
    const first = queue.process();
    const second = queue.process();
    await Promise.resolve();
    expect(started).toBe(1);

    release();
    expect(await Promise.all([first, second])).toEqual([1, 0]);
    expect(completed).toBe(1);
  });
});
