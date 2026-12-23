import {
  COMPONENT_OPTIONS,
  createComponentContext,
  disposeComponentContext,
  isComponentFn,
  resolveProps,
  runMountHooks,
  runWithComponentContext,
} from './component.js';
import { effect, runWithOwner } from './signals.js';
import type { Child, ForProps, Props, ShowProps, VNode } from './vnode.js';
import { ForType, Fragment, ShowType, isRaw, isVNode, readAccessor } from './vnode.js';
import { isSafeAttributeName, isSafeTagName, isUnsafeUrlAttribute } from './url-safety.js';

export interface Mounted {
  dispose(): void;
}

export function disposeAll(items: Mounted[]): void {
  for (const item of [...items].reverse()) {
    try {
      item.dispose();
    } catch (error) {
      console.error('[quoravel/ui] dispose error:', error);
    }
  }
  items.length = 0;
}

export class HydrationMismatchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'HydrationMismatchError';
  }
}

let hydrationWarnings = true;

/** Enables/disables console warnings when hydration falls back to a full render. */
export function setHydrationWarnings(enabled: boolean): void {
  hydrationWarnings = enabled;
}

// ---------------------------------------------------------------------------
// Shared DOM helpers
// ---------------------------------------------------------------------------

function insertText(parent: Node, before: Node | null, value: string): void {
  const previous = before ? before.previousSibling : parent.lastChild;
  if (previous && previous.nodeType === 3) {
    (previous as Text).appendData(value);
    return;
  }
  parent.insertBefore(document.createTextNode(value), before);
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

export function applyProp(el: Element, key: string, value: unknown): void {
  if (!isSafeAttributeName(key) || /^on[a-z]/i.test(key)) return;
  if (isUnsafeUrlAttribute(key, value)) {
    el.removeAttribute(key);
    return;
  }

  if (key === 'class' || key === 'className') {
    const className = normalizeClass(value);
    if (className) el.setAttribute('class', className);
    else el.removeAttribute('class');
    return;
  }

  if (key === 'style') {
    if (value && typeof value === 'object') {
      (el as HTMLElement).removeAttribute('style');
      Object.assign((el as HTMLElement).style, value as Record<string, string>);
    } else {
      const style = normalizeStyle(value);
      if (style) el.setAttribute('style', style);
      else el.removeAttribute('style');
    }
    return;
  }

  if (key === 'value' && 'value' in el) {
    (el as HTMLInputElement).value = value === null || value === undefined ? '' : String(value);
    return;
  }

  if ((key === 'checked' || key === 'selected') && key in el) {
    (el as unknown as Record<string, unknown>)[key] = Boolean(value);
    return;
  }

  if (key === 'disabled' || key === 'required' || key === 'readOnly' || key === 'multiple') {
    if (value) el.setAttribute(key === 'readOnly' ? 'readonly' : key.toLowerCase(), '');
    else el.removeAttribute(key === 'readOnly' ? 'readonly' : key.toLowerCase());
    return;
  }

  if (value === false || value === null || value === undefined) {
    el.removeAttribute(key);
    return;
  }
  if (value === true) {
    el.setAttribute(key, '');
    return;
  }
  el.setAttribute(key, String(value));
}

function isEventKey(key: string): boolean {
  return /^on[a-z]/i.test(key);
}

function applyProps(el: Element, props: Props, bag: Mounted[], mode: 'mount' | 'hydrate'): void {
  for (const [key, value] of Object.entries(props)) {
    if (key === 'children' || key === 'key') continue;

    if (key === 'ref') {
      if (typeof value === 'function') {
        const ref = value as (el: Element | null) => void;
        ref(el);
        bag.push({ dispose: () => ref(null) });
      }
      continue;
    }

    if (isEventKey(key)) {
      const event = key.slice(2).toLowerCase();
      if (typeof value === 'function') {
        el.addEventListener(event, value as EventListener);
        bag.push({ dispose: () => el.removeEventListener(event, value as EventListener) });
      }
      continue;
    }

    if (key === 'innerHTML') {
      throw new Error('Prop innerHTML tidak diizinkan. Gunakan raw() secara eksplisit.');
    }

    if (typeof value === 'function') {
      const read = value as () => unknown;
      let first = mode === 'hydrate';
      const dispose = effect(() => {
        const next = read();
        if (first) {
          first = false;
          return;
        }
        applyProp(el, key, next);
      });
      bag.push({ dispose });
      continue;
    }

    applyProp(el, key, value);
  }
}

// ---------------------------------------------------------------------------
// Mount (client render)
// ---------------------------------------------------------------------------

export function render(vnode: Child, container: Element): () => void {
  const start = document.createComment('q-root');
  const end = document.createComment('/q-root');
  container.append(start, end);

  const bag: Mounted[] = [];
  mountChild(vnode, container, end, bag);

  return () => {
    disposeAll(bag);
    let node: Node | null = start.nextSibling;
    while (node && node !== end) {
      const next: Node | null = node.nextSibling;
      node.parentNode?.removeChild(node);
      node = next;
    }
    start.remove();
    end.remove();
  };
}

export function mountChild(child: Child, parent: Node, before: Node | null, bag: Mounted[]): void {
  if (child === null || child === undefined || typeof child === 'boolean') return;

  if (typeof child === 'string' || typeof child === 'number') {
    insertText(parent, before, String(child));
    return;
  }

  if (Array.isArray(child)) {
    for (const item of child) mountChild(item, parent, before, bag);
    return;
  }

  if (isRaw(child)) {
    mountRaw(child.html, parent, before);
    return;
  }

  if (typeof child === 'function') {
    mountRegion(child, parent, before, bag, 'mount');
    return;
  }

  if (isVNode(child)) {
    mountVNode(child, parent, before, bag);
  }
}

function mountRaw(markup: string, parent: Node, before: Node | null): void {
  const template = document.createElement('template');
  template.innerHTML = markup;
  parent.insertBefore(template.content, before);
}

function mountVNode(vnode: VNode, parent: Node, before: Node | null, bag: Mounted[]): void {
  const type = vnode.type;

  if (type === Fragment) {
    for (const child of vnode.children) mountChild(child, parent, before, bag);
    return;
  }

  if (type === ShowType) {
    mountRegion(showAccessor(vnode.props as unknown as ShowProps), parent, before, bag, 'mount');
    return;
  }

  if (type === ForType) {
    {
      const props = vnode.props as unknown as ForProps<unknown>;
      if (props.key) mountForRegion(props, parent, before, bag, 'mount');
      else mountRegion(forAccessor(props), parent, before, bag, 'mount');
    }
    return;
  }

  if (isComponentFn(type)) {
    mountComponent(vnode, parent, before, bag);
    return;
  }

  if (!isSafeTagName(type as string)) throw new Error(`Nama tag HTML tidak valid: "${String(type)}".`);
  const el = document.createElement(type as string);
  const innerBag: Mounted[] = [];
  for (const child of vnode.children) mountChild(child, el, null, innerBag);
  // Props diterapkan setelah children agar `value` pada <select> melihat
  // opsi yang sudah ter-mount.
  applyProps(el, vnode.props, innerBag, 'mount');
  parent.insertBefore(el, before);

  bag.push({
    dispose: () => {
      disposeAll(innerBag);
      el.remove();
    },
  });
}

function mountComponent(vnode: VNode, parent: Node, before: Node | null, bag: Mounted[]): void {
  const options = (vnode.type as unknown as { [COMPONENT_OPTIONS]: import('./component.js').ComponentOptions })[
    COMPONENT_OPTIONS
  ];
  const context = createComponentContext();
  const innerBag: Mounted[] = [];

  runWithComponentContext(context, () => {
    const props = resolveProps(options.props, vnode.props);
    const renderFn = runWithOwner(context, () => options.setup(props));
    runWithOwner(context, () => mountChild(renderFn(props), parent, before, innerBag));
  });
  runMountHooks(context);

  bag.push({
    dispose: () => {
      disposeAll(innerBag);
      disposeComponentContext(context);
    },
  });
}

function forAccessor<T>(props: ForProps<T>): () => Child {
  return () => readAccessor(props.each).map((item, index) => props.children(item, index)) as Child;
}

function showAccessor(props: ShowProps): () => Child {
  return () => {
    const condition = readAccessor(props.when);
    if (!condition) return props.fallback ?? null;
    return typeof props.children === 'function' ? (props.children as () => Child)() : props.children;
  };
}


/** Mounts a dynamic region delimited by comment markers and re-renders it when its dependencies change. */
function mountRegion(
  read: () => Child,
  parent: Node,
  before: Node | null,
  bag: Mounted[],
  mode: 'mount' | 'hydrate',
  hydrateCursor?: HydrationCursor,
): void {
  let start: Comment;
  let end: Comment;
  let inner: Mounted[] = [];

  if (mode === 'hydrate' && hydrateCursor) {
    start = hydrateCursor.claimComment('q');
    end = findMatchingEnd(start);
    const contentCursor = new HydrationCursor(parent).seek(start.nextSibling);
    hydrateChild(read(), parent, contentCursor, inner);
    hydrateCursor.seek(end.nextSibling);
  } else {
    start = document.createComment('q');
    end = document.createComment('/q');
    parent.insertBefore(start, before);
    parent.insertBefore(end, before);
  }

  const clear = (): void => {
    disposeAll(inner);
    inner = [];
    let node: Node | null = start.nextSibling;
    while (node && node !== end) {
      const next: Node | null = node.nextSibling;
      node.parentNode?.removeChild(node);
      node = next;
    }
  };

  let first = mode === 'hydrate';
  const dispose = effect(() => {
    const value = read();
    if (first) {
      first = false;
      return;
    }
    clear();
    mountChild(value, parent, end, inner);
  });

  bag.push({
    dispose: () => {
      dispose();
      clear();
      start.remove();
      end.remove();
    },
  });
}

function findMatchingEnd(start: Comment): Comment {
  let depth = 0;
  let node: Node | null = start.nextSibling;
  while (node) {
    if (node.nodeType === 8) {
      const data = (node as Comment).data.trim();
      if (data === 'q') depth++;
      else if (data === '/q') {
        if (depth === 0) return node as Comment;
        depth--;
      }
    }
    node = node.nextSibling;
  }
  throw new HydrationMismatchError('Penanda akhir region <!--/q--> tidak ditemukan.');
}


interface ForItemMount {
  key: string | number;
  start: Comment;
  end: Comment;
  bag: Mounted[];
}

function forItemKey<T>(props: ForProps<T>, item: T, index: number): string | number {
  return props.key ? props.key(item, index) : index;
}

function assertUniqueKeys<T>(props: ForProps<T>, items: readonly T[]): Array<string | number> {
  const keys = items.map((item, index) => forItemKey(props, item, index));
  if (new Set(keys).size !== keys.length) {
    throw new Error('For() menerima key duplikat. Setiap item harus memiliki key yang unik.');
  }
  return keys;
}

function mountForItem<T>(
  props: ForProps<T>,
  item: T,
  index: number,
  key: string | number,
  parent: Node,
  before: Node | null,
): ForItemMount {
  const start = document.createComment('q-item');
  const end = document.createComment('/q-item');
  const itemBag: Mounted[] = [];
  parent.insertBefore(start, before);
  parent.insertBefore(end, before);
  mountChild(props.children(item, index), parent, end, itemBag);
  return { key, start, end, bag: itemBag };
}

function removeForItem(item: ForItemMount): void {
  disposeAll(item.bag);
  let node: Node | null = item.start;
  while (node) {
    const next: Node | null = node.nextSibling;
    node.parentNode?.removeChild(node);
    if (node === item.end) break;
    node = next;
  }
}

function moveForItem(item: ForItemMount, parent: Node, before: Node | null): void {
  if (item.end.nextSibling === before) return;
  const fragment = document.createDocumentFragment();
  let node: Node | null = item.start;
  while (node) {
    const next: Node | null = node.nextSibling;
    fragment.appendChild(node);
    if (node === item.end) break;
    node = next;
  }
  parent.insertBefore(fragment, before);
}

function reconcileFor<T>(
  props: ForProps<T>,
  items: readonly T[],
  parent: Node,
  end: Comment,
  current: ForItemMount[],
): ForItemMount[] {
  const keys = assertUniqueKeys(props, items);
  const previous = new Map<string | number, ForItemMount>(current.map((item) => [item.key, item] as const));
  const next = items.map((item, index) => {
    const key = keys[index]!;
    const existing = previous.get(key);
    if (existing) {
      previous.delete(key);
      return existing;
    }
    return mountForItem(props, item, index, key, parent, end);
  });

  for (const removed of previous.values()) removeForItem(removed);

  let before: Node | null = end;
  for (let index = next.length - 1; index >= 0; index--) {
    const item = next[index]!;
    moveForItem(item, parent, before);
    before = item.start;
  }
  return next;
}

function mountForRegion<T>(
  props: ForProps<T>,
  parent: Node,
  before: Node | null,
  bag: Mounted[],
  mode: 'mount' | 'hydrate',
  cursor?: HydrationCursor,
): void {
  let start: Comment;
  let end: Comment;
  let items: ForItemMount[] = [];

  if (mode === 'hydrate' && cursor) {
    start = cursor.claimComment('q');
    end = findMatchingEnd(start);
    const itemCursor = new HydrationCursor(parent).seek(start.nextSibling);
    const values = readAccessor(props.each);
    const keys = assertUniqueKeys(props, values);
    values.forEach((item, index) => {
      const itemStart = itemCursor.claimComment('q-item');
      const itemEnd = findMatchingItemEnd(itemStart);
      const childCursor = new HydrationCursor(parent).seek(itemStart.nextSibling);
      const itemBag: Mounted[] = [];
      hydrateChild(props.children(item, index), parent, childCursor, itemBag);
      if (childCursor.peek() !== itemEnd) {
        throw new HydrationMismatchError('Isi item For() tidak cocok dengan markup SSR.');
      }
      itemCursor.seek(itemEnd.nextSibling);
      items.push({ key: keys[index]!, start: itemStart, end: itemEnd, bag: itemBag });
    });
    if (itemCursor.peek() !== end) {
      throw new HydrationMismatchError('Jumlah item For() tidak cocok dengan markup SSR.');
    }
    cursor.seek(end.nextSibling);
  } else {
    start = document.createComment('q');
    end = document.createComment('/q');
    parent.insertBefore(start, before);
    parent.insertBefore(end, before);
    items = reconcileFor(props, readAccessor(props.each), parent, end, items);
  }

  let first = mode === 'hydrate';
  const dispose = effect(() => {
    const values = readAccessor(props.each);
    if (first) {
      first = false;
      return;
    }
    items = reconcileFor(props, values, parent, end, items);
  });

  bag.push({
    dispose: () => {
      dispose();
      for (const item of items) removeForItem(item);
      start.remove();
      end.remove();
    },
  });
}

function findMatchingItemEnd(start: Comment): Comment {
  let depth = 0;
  let node: Node | null = start.nextSibling;
  while (node) {
    if (node.nodeType === 8) {
      const data = (node as Comment).data.trim();
      if (data === 'q-item') depth++;
      else if (data === '/q-item') {
        if (depth === 0) return node as Comment;
        depth--;
      }
    }
    node = node.nextSibling;
  }
  throw new HydrationMismatchError('Penanda akhir item For() tidak ditemukan.');
}

// ---------------------------------------------------------------------------
// Hydration
// ---------------------------------------------------------------------------

class HydrationCursor {
  private node: Node | null;

  constructor(parent: Node) {
    this.node = parent.firstChild;
  }

  seek(node: Node | null): this {
    this.node = node;
    return this;
  }

  peek(): Node | null {
    return this.node;
  }

  private advance(): void {
    this.node = this.node?.nextSibling ?? null;
  }

  claimComment(expected: string): Comment {
    const node = this.node;
    if (!node || node.nodeType !== 8 || (node as Comment).data.trim() !== expected) {
      throw new HydrationMismatchError(`Mengharapkan penanda komentar <!--${expected}-->.`);
    }
    this.advance();
    return node as Comment;
  }

  claimElement(tag: string): Element {
    const node = this.node;
    if (!node || node.nodeType !== 1 || (node as Element).tagName.toLowerCase() !== tag.toLowerCase()) {
      throw new HydrationMismatchError(
        `Mengharapkan elemen <${tag}> tetapi menemukan ${node ? node.nodeName : 'akhir dokumen'}.`,
      );
    }
    this.advance();
    return node as Element;
  }

  claimText(expected: string): Text {
    const node = this.node;
    if (!node || node.nodeType !== 3) {
      throw new HydrationMismatchError(`Mengharapkan teks "${expected}".`);
    }
    const text = node as Text;
    if (!text.data.startsWith(expected)) {
      throw new HydrationMismatchError(`Teks server "${text.data}" tidak cocok dengan "${expected}".`);
    }
    if (text.data.length > expected.length) {
      text.splitText(expected.length);
    }
    this.advance();
    return text;
  }
}

export function hydrate(vnode: Child, container: Element): () => void {
  const startNode = container.firstChild;
  const endNode: Node | null = null;
  const bag: Mounted[] = [];

  try {
    const cursor = new HydrationCursor(container);
    hydrateChild(vnode, container, cursor, bag);

    let rest = cursor.peek();
    while (rest && rest.nodeType === 3 && rest.textContent?.trim() === '') rest = rest.nextSibling;
    if (rest) throw new HydrationMismatchError(`Masih ada node tersisa: ${rest.nodeName}.`);

    return () => {
      clearRange(startNode, endNode);
      disposeAll(bag);
    };
  } catch (error) {
    if (hydrationWarnings) {
      console.warn('[quoravel/ui] Hydration mismatch, melakukan render ulang di klien:', error);
    }
    disposeAll(bag);
    container.replaceChildren();
    return render(vnode, container);
  }
}

function clearRange(start: Node | null, end: Node | null): void {
  let node = start;
  while (node && node !== end) {
    const next: Node | null = node.nextSibling;
    node.parentNode?.removeChild(node);
    node = next;
  }
}

function hydrateChild(child: Child, parent: Node, cursor: HydrationCursor, bag: Mounted[]): void {
  if (child === null || child === undefined || typeof child === 'boolean') return;

  if (typeof child === 'string' || typeof child === 'number') {
    cursor.claimText(String(child));
    return;
  }

  if (Array.isArray(child)) {
    for (const item of child) hydrateChild(item, parent, cursor, bag);
    return;
  }

  if (isRaw(child)) {
    throw new HydrationMismatchError('HTML mentah tidak dapat dihidrasi.');
  }

  if (typeof child === 'function') {
    mountRegion(child, parent, null, bag, 'hydrate', cursor);
    return;
  }

  if (isVNode(child)) {
    hydrateVNode(child, parent, cursor, bag);
  }
}

function hydrateVNode(vnode: VNode, parent: Node, cursor: HydrationCursor, bag: Mounted[]): void {
  const type = vnode.type;

  if (type === Fragment) {
    for (const child of vnode.children) hydrateChild(child, parent, cursor, bag);
    return;
  }

  if (type === ShowType) {
    mountRegion(showAccessor(vnode.props as unknown as ShowProps), parent, null, bag, 'hydrate', cursor);
    return;
  }

  if (type === ForType) {
    {
      const props = vnode.props as unknown as ForProps<unknown>;
      if (props.key) mountForRegion(props, parent, null, bag, 'hydrate', cursor);
      else mountRegion(forAccessor(props), parent, null, bag, 'hydrate', cursor);
    }
    return;
  }

  if (isComponentFn(type)) {
    const options = type[COMPONENT_OPTIONS];
    const context = createComponentContext();
    runWithComponentContext(context, () => {
      const props = resolveProps(options.props, vnode.props);
      const renderFn = runWithOwner(context, () => options.setup(props));
      runWithOwner(context, () => hydrateChild(renderFn(props), parent, cursor, bag));
    });
    runMountHooks(context);
    bag.push({ dispose: () => disposeComponentContext(context) });
    return;
  }

  if (!isSafeTagName(type as string)) throw new Error(`Nama tag HTML tidak valid: "${String(type)}".`);
  const el = cursor.claimElement(type as string);
  const innerBag: Mounted[] = [];
  applyProps(el, vnode.props, innerBag, 'hydrate');
  const childCursor = new HydrationCursor(el);
  for (const child of vnode.children) hydrateChild(child, el, childCursor, innerBag);

  let rest = childCursor.peek();
  while (rest && rest.nodeType === 3 && rest.textContent?.trim() === '') rest = rest.nextSibling;
  if (rest) throw new HydrationMismatchError(`Anak <${type as string}> tidak habis dihidrasi.`);

  bag.push({
    dispose: () => {
      disposeAll(innerBag);
      el.remove();
    },
  });
}
