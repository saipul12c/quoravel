import type { Child } from '@quoravel/ui';
import { renderDocument, renderToString } from '@quoravel/ui';

export interface PageOptions {
  title: string;
  state?: Record<string, unknown>;
  status?: number;
}

/** Renders a UI tree into a full HTML document. */
export function renderPage(view: Child, options: PageOptions): Response {
  const html = renderDocument({
    title: options.title,
    body: renderToString(view),
    state: options.state ?? {},
    head: [
      '<link rel="stylesheet" href="/assets/tailwind.css">',
      '<link rel="stylesheet" href="/assets/app.css">',
    ].join('\n'),
  });

  return new Response(html, {
    headers: { 'content-type': 'text/html; charset=utf-8' },
    ...(options.status ? { status: options.status } : {}),
  });
}
