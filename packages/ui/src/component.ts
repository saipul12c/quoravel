import type { Child, Component, Props } from './vnode.js';

export const COMPONENT_OPTIONS = Symbol.for('quoravel.component.options');

export type PropType = 'string' | 'number' | 'boolean' | 'object' | 'array' | 'function' | 'any';

export interface PropDefinition {
  type?: PropType;
  required?: boolean;
  default?: unknown;
}

export type PropsSchema = Record<string, PropDefinition>;

export type RenderFunction = (props: Props) => Child;

export interface ComponentOptions {
  name?: string;
  props?: PropsSchema;
  setup: (props: Props) => RenderFunction;
}

export interface ComponentFn extends Component {
  [COMPONENT_OPTIONS]: ComponentOptions;
}

/** Declarative component: `defineComponent({ props, setup })`. */
export function defineComponent(options: ComponentOptions): ComponentFn {
  const component = ((props: Props): Child => {
    const resolved = resolveProps(options.props, props);
    return options.setup(resolved)(resolved);
  }) as ComponentFn;
  component[COMPONENT_OPTIONS] = options;
  return component;
}

export function isComponentFn(value: unknown): value is ComponentFn {
  return typeof value === 'function' && COMPONENT_OPTIONS in value;
}

function typeMatches(type: PropType, value: unknown): boolean {
  switch (type) {
    case 'array':
      return Array.isArray(value);
    case 'object':
      return typeof value === 'object' && value !== null && !Array.isArray(value);
    case 'any':
      return true;
    default:
      return typeof value === type;
  }
}

/** Applies defaults, validates required props and types. */
export function resolveProps(schema: PropsSchema | undefined, raw: Props): Props {
  if (!schema) return { ...raw };
  const resolved = Object.create(null) as Props;

  for (const [name, definition] of Object.entries(schema)) {
    let value = Object.hasOwn(raw, name) ? raw[name] : undefined;

    if (value === undefined && 'default' in definition) {
      value = typeof definition.default === 'function' ? (definition.default as () => unknown)() : definition.default;
    }

    if (value === undefined) {
      if (definition.required) {
        throw new Error(`Prop "${name}" wajib diisi.`);
      }
      continue;
    }

    if (definition.type && !typeMatches(definition.type, value)) {
      throw new Error(`Prop "${name}" harus bertipe ${definition.type}, diterima ${typeof value}.`);
    }

    resolved[name] = value;
  }

  for (const [name, value] of Object.entries(raw)) {
    if (!Object.hasOwn(resolved, name)) resolved[name] = value;
  }
  return resolved;
}

// ---------------------------------------------------------------------------
// Component instance context (lifecycle hooks + owned cleanups)
// ---------------------------------------------------------------------------

export interface ComponentContext {
  cleanups: Array<() => void>;
  readonly mountHooks: Array<() => void>;
  readonly unmountHooks: Array<() => void>;
  mounted: boolean;
}

let activeContext: ComponentContext | undefined;

export function createComponentContext(): ComponentContext {
  return { cleanups: [], mountHooks: [], unmountHooks: [], mounted: false };
}

export function runWithComponentContext<T>(context: ComponentContext, fn: () => T): T {
  const previous = activeContext;
  activeContext = context;
  try {
    return fn();
  } finally {
    activeContext = previous;
  }
}

export function onMount(fn: () => void): void {
  if (!activeContext) {
    throw new Error('onMount() hanya boleh dipanggil saat setup komponen.');
  }
  activeContext.mountHooks.push(fn);
}

export function onUnmount(fn: () => void): void {
  if (!activeContext) {
    throw new Error('onUnmount() hanya boleh dipanggil saat setup komponen.');
  }
  activeContext.unmountHooks.push(fn);
}

export function runMountHooks(context: ComponentContext): void {
  if (context.mounted) return;
  context.mounted = true;
  for (const hook of context.mountHooks.splice(0)) hook();
}

export function disposeComponentContext(context: ComponentContext): void {
  for (const fn of context.cleanups.splice(0).reverse()) {
    try {
      fn();
    } catch (error) {
      console.error('[quoravel/ui] component cleanup error:', error);
    }
  }
  for (const hook of context.unmountHooks.splice(0)) {
    try {
      hook();
    } catch (error) {
      console.error('[quoravel/ui] onUnmount error:', error);
    }
  }
}
