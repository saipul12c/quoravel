import {
  COMPONENT_OPTIONS,
  createComponentContext,
  disposeComponentContext,
  isComponentFn,
  resolveProps,
  runWithComponentContext,
} from './component.js';
import { runWithOwner } from './signals.js';
import type { Child, ForProps, Props, ShowProps, VNode } from './vnode.js';
import { ForType, Fragment, ShowType, isRaw, isVNode, readAccessor } from './vnode.js';
import { isSafeAttributeName, isSafeTagName, isUnsafeUrlAttribute } from './url-safety.js';

const VOID_ELEMENTS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);

export function escapeText(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function escapeAttribute(value: string): string {
  return escapeText(value).replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function normalizeClass(value: unknown): string {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.filter(Boolean).map(String).join(' ');
  if (value && typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>)
      .filter(([, enabled]) => Boolean(enabled))
      .map(([name]) => name)
      .join(' ');
  }
  return value ? String(value) : '';
}

function normalizeStyle(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== null && v !== undefined && v !== '')
      .map(([key, v]) => `${key.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}: ${String(v)}`)
      .join('; ');
  }
  return '';
}

function ssrProps(props: Props): string {
  let out = '';

  for (const [key, rawValue] of Object.entries(props)) {
    if (key === 'children' || key === 'key' || key === 'ref') continue;
    if (!isSafeAttributeName(key)) continue;
    if (/^on[a-z]/i.test(key)) continue;
    if (key === 'innerHTML') {
      throw new Error('Prop innerHTML tidak diizinkan. Gunakan raw() secara eksplisit.');
    }

    const value = typeof rawValue === 'function' ? (rawValue as () => unknown)() : rawValue;

    if (key === 'class' || key === 'className') {
      const className = normalizeClass(value);
      if (className) out += ` class="${escapeAttribute(className)}"`;
      continue;
    }

    if (key === 'style') {
      const style = normalizeStyle(value);
      if (style) out += ` style="${escapeAttribute(style)}"`;
      continue;
    }

    if (value === null || value === undefined || value === false) continue;
    if (isUnsafeUrlAttribute(key, value)) continue;
    if (value === true) {
      out += ` ${key}`;
      continue;
    }
    out += ` ${key}="${escapeAttribute(String(value))}"`;
  }

  return out;
}

/** Serializes a component tree to an HTML string with hydration markers. */
export interface RenderOptions {
  /** Called when a component throws; the component is replaced by a marker. */
  onError?: (error: unknown) => void;
}

interface SsrState {
  onError?: (error: unknown) => void;
}

let state: SsrState = {};

export function renderToString(child: Child, options: RenderOptions = {}): string {
  const previous = state;
  state = options;
  try {
    return ssrChild(child);
  } finally {
    state = previous;
  }
}

function ssrChild(child: Child): string {
  if (child === null || child === undefined || typeof child === 'boolean') return '';
  if (typeof child === 'string') return escapeText(child);
  if (typeof child === 'number') return escapeText(String(child));
  if (Array.isArray(child)) return child.map(ssrChild).join('');
  if (isRaw(child)) return child.html;
  if (typeof child === 'function') return region(child);
  if (isVNode(child)) return ssrVNode(child);
  return '';
}

function region(render: () => Child): string {
  return `<!--q-->${ssrChild(render())}<!--/q-->`;
}

function ssrVNode(vnode: VNode): string {
  const type = vnode.type;

  if (type === Fragment) return vnode.children.map(ssrChild).join('');

  if (type === ShowType) {
    const props = vnode.props as unknown as ShowProps;
    return region(() =>
      readAccessor(props.when)
        ? typeof props.children === 'function'
          ? (props.children as () => Child)()
          : props.children
        : (props.fallback ?? null),
    );
  }

  if (type === ForType) {
    const props = vnode.props as unknown as ForProps<unknown>;
    const items = readAccessor(props.each);
    if (!props.key) {
      return region(() => items.map((item, index) => props.children(item, index)) as Child);
    }
    const keys = items.map((item, index) => props.key!(item, index));
    if (new Set(keys).size !== keys.length) {
      throw new Error('For() menerima key duplikat. Setiap item harus memiliki key yang unik.');
    }
    return '<!--q-->' + items
      .map((item, index) => '<!--q-item-->' + ssrChild(props.children(item, index)) + '<!--/q-item-->')
      .join('') + '<!--/q-->';
  }

  if (isComponentFn(type)) {
    const options = type[COMPONENT_OPTIONS];
    const context = createComponentContext();
    try {
      return runWithComponentContext(context, () => {
        const props = resolveProps(options.props, vnode.props);
        const renderFn = runWithOwner(context, () => options.setup(props));
        return ssrChild(renderFn(props));
      });
    } catch (error) {
      // A failed component must not take down the whole page.
      state.onError?.(error);
      return '<!--q-error-->';
    } finally {
      // Effects created during SSR are not needed after the HTML is produced.
      disposeComponentContext(context);
    }
  }

  const tag = type as string;
  if (!isSafeTagName(tag)) throw new Error(`Nama tag HTML tidak valid: "${tag}".`);
  const attrs = ssrProps(vnode.props);
  if (VOID_ELEMENTS.has(tag)) return `<${tag}${attrs}>`;
  return `<${tag}${attrs}>${vnode.children.map(ssrChild).join('')}</${tag}>`;
}

// ---------------------------------------------------------------------------
// State & document helpers
// ---------------------------------------------------------------------------

/**
 * Serializes SSR state into a JSON script tag, escaping `<`, `>`, `&`,
 * U+2028 and U+2029 to prevent script-context injection.
 */
export function serializeState(state: Record<string, unknown>): string {
  const json = JSON.stringify(state)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
  return `<script type="application/json" id="__QUORAVEL_STATE__">${json}</script>`;
}

export interface DocumentOptions {
  body: string;
  state?: Record<string, unknown>;
  title?: string;
  head?: string;
  lang?: string;
}

/** Builds a complete HTML document around SSR output. */
export function renderDocument(options: DocumentOptions): string {
  const title = escapeText(options.title ?? 'Quoravel');
  const state = options.state ? serializeState(options.state) : '';
  return `<!doctype html>
<html lang="${escapeAttribute(options.lang ?? 'id')}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
${options.head ?? ''}
</head>
<body>
<div id="app">${options.body}</div>
${state}
</body>
</html>`;
}
