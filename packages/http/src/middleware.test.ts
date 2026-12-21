import { describe, expect, it } from 'vitest';
import { compose } from './middleware.js';
import type { HttpContextContract, Middleware } from '@quoravel/contracts';

const context = {} as HttpContextContract;

describe('compose', () => {
  it('runs middleware in onion order', async () => {
    const order: string[] = [];
    const wrap = (name: string): Middleware => async (_ctx, next) => {
      order.push(`${name}:before`);
      const response = await next();
      order.push(`${name}:after`);
      return response;
    };

    const run = compose([wrap('a'), wrap('b')], async () => {
      order.push('handler');
      return new Response('ok');
    });

    const response = await run(context);
    expect(await response.text()).toBe('ok');
    expect(order).toEqual(['a:before', 'b:before', 'handler', 'b:after', 'a:after']);
  });

  it('rejects calling next() twice', async () => {
    const bad: Middleware = async (_ctx, next) => {
      await next();
      return next();
    };

    const run = compose([bad], async () => new Response('ok'));
    await expect(run(context)).rejects.toThrow(/lebih dari sekali/);
  });

  it('propagates errors thrown by handlers', async () => {
    const run = compose([], async () => {
      throw new Error('gagal');
    });
    await expect(run(context)).rejects.toThrow('gagal');
  });
});
