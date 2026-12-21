import type { HttpContextContract } from '@quoravel/contracts';
import type { Child } from '@quoravel/ui';
import { renderDocument, renderToString } from '@quoravel/ui';
import { asset } from './assets';
import { csrf } from './csrf';

export interface PageOptions {
  title: string;
  state?: Record<string, unknown>;
  status?: number;
}

/** Renders a UI tree to a full HTML document (SSR + hydration state). */
export function renderPage(ctx: HttpContextContract, view: Child, options: PageOptions): Response {
  if (!ctx.session) throw new Error('Session belum aktif: pasang sessionMiddleware.');

  const body = renderToString(view);
  const state = { csrfToken: csrf.token(ctx.session), ...(options.state ?? {}) };

  const html = renderDocument({
    title: options.title,
    body,
    state,
    head: [
      '<link rel="stylesheet" href="/assets/app.css">',
      `<script type="module" src="${asset('client.ts')}"></script>`,
    ].join('\n'),
  });

  return ctx.html(html, options.status ? { status: options.status } : {});
}
