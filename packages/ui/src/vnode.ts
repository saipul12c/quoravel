export type Primitive = string | number | boolean | null | undefined;

export type Props = Record<string, unknown>;

export type Child = VNode | Primitive | (() => Child) | Child[] | RawHtml;

export type Component = (props: Props) => Child;

export type VNodeType = string | Component | symbol;

export interface VNode {
  readonly type: VNodeType;
  readonly props: Props;
  readonly children: Child[];
}

export interface RawHtml {
  readonly __raw: true;
  readonly html: string;
}

export const Fragment = Symbol.for('quoravel.fragment');
export const ShowType = Symbol.for('quoravel.show');
export const ForType = Symbol.for('quoravel.for');
export const RawType = Symbol.for('quoravel.raw');

export function h(type: VNodeType, props?: Props | null, ...children: Child[]): VNode {
  const merged = { ...(props ?? {}) };
  const childList: Child[] =
    children.length > 0 ? children : merged.children !== undefined ? [merged.children as Child] : [];
  delete merged.children;
  return { type, props: merged, children: childList };
}

export function fragment(...children: Child[]): VNode {
  return h(Fragment, null, ...children);
}

export function raw(html: string): RawHtml {
  return { __raw: true, html };
}

export function isRaw(value: unknown): value is RawHtml {
  return typeof value === 'object' && value !== null && (value as RawHtml).__raw === true;
}

export function isVNode(value: unknown): value is VNode {
  return (
    typeof value === 'object' &&
    value !== null &&
    'type' in value &&
    'props' in value &&
    Array.isArray((value as VNode).children)
  );
}

export type Accessor<T> = T | (() => T);

export function readAccessor<T>(value: Accessor<T>): T {
  return typeof value === 'function' ? (value as () => T)() : value;
}

export interface ShowProps {
  when: Accessor<unknown>;
  fallback?: Child;
  children: Child | (() => Child);
}

export function Show(props: ShowProps): VNode {
  return { type: ShowType, props: { ...props }, children: [] };
}

export interface ForProps<T> {
  each: Accessor<readonly T[]>;
  children: (item: T, index: number) => Child;
  /** Stable identity for each item. Defaults to the current index for backwards compatibility. */
  key?: (item: T, index: number) => string | number;
}

export function For<T>(props: ForProps<T>): VNode {
  return { type: ForType, props: { ...props } as Props, children: [] };
}
