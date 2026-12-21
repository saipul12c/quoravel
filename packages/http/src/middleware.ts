import type { Middleware } from '@quoravel/contracts';

/**
 * Composes middleware into an onion pipeline. `next()` may only be called
 * once per middleware; async ordering is preserved.
 */
export function compose(
  middleware: Middleware[],
  final: (ctx: Parameters<Middleware>[0]) => Promise<Response>,
): (ctx: Parameters<Middleware>[0]) => Promise<Response> {
  return (ctx) => {
    let lastIndex = -1;

    const dispatch = (index: number): Promise<Response> => {
      if (index <= lastIndex) {
        return Promise.reject(new Error('next() dipanggil lebih dari sekali dalam middleware.'));
      }
      lastIndex = index;
      const current = middleware[index];
      if (!current) return final(ctx);
      return Promise.resolve(current(ctx, () => dispatch(index + 1)));
    };

    return dispatch(0);
  };
}
