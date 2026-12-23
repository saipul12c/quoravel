/**
 * @quoravel/hooks
 *
 * Lifecycle hooks with two flavours:
 * - **Actions** run side effects for an event (`app.booted`).
 * - **Filters** transform a value through a chain (`config.value`).
 *
 * Lower `priority` numbers run first (WordPress-style); ties keep
 * registration order.
 */

export type ActionCallback = (payload: unknown) => void | Promise<void>;

export type FilterCallback<T = unknown> = (value: T) => T | Promise<T>;

export interface HookOptions {
  /** Lower runs first. Default `10`. */
  priority?: number;
  /** Remove the hook after its first invocation. */
  once?: boolean;
}

/** Removes a registered hook. Safe to call more than once. */
export type Unhook = () => void;

interface RegisteredHook {
  id: number;
  priority: number;
  once: boolean;
  callback: ActionCallback | FilterCallback;
}

const DEFAULT_PRIORITY = 10;

export class HookRegistry {
  private readonly actions = new Map<string, RegisteredHook[]>();
  private readonly filters = new Map<string, RegisteredHook[]>();
  private nextId = 1;

  /** Registers a side-effect hook. Returns an unhook function. */
  addAction(name: string, callback: ActionCallback, options: HookOptions = {}): Unhook {
    return this.register(this.actions, name, callback, options);
  }

  /** Registers a value-transforming hook. Returns an unhook function. */
  addFilter<T>(name: string, callback: FilterCallback<T>, options: HookOptions = {}): Unhook {
    return this.register(this.filters, name, callback as FilterCallback, options);
  }

  /** Alias of `addAction` for WordPress-style naming. */
  action(name: string, callback: ActionCallback, options: HookOptions = {}): Unhook {
    return this.addAction(name, callback, options);
  }

  /** Alias of `addFilter` for WordPress-style naming. */
  filter<T>(name: string, callback: FilterCallback<T>, options: HookOptions = {}): Unhook {
    return this.addFilter(name, callback, options);
  }

  /** Runs every action registered for `name`, in priority order. */
  async runAction(name: string, payload?: unknown): Promise<number> {
    const hooks = this.snapshot(this.actions, name);
    for (const hook of hooks) {
      if (hook.once) this.removeById(this.actions, name, hook.id);
      await (hook.callback as ActionCallback)(payload);
    }
    return hooks.length;
  }

  /** Alias of `runAction` for WordPress-style naming. */
  async doAction(name: string, payload?: unknown): Promise<number> {
    return this.runAction(name, payload);
  }

  /** Passes `value` through every filter registered for `name`. */
  async applyFilters<T>(name: string, value: T): Promise<T> {
    let current: unknown = value;
    for (const hook of this.snapshot(this.filters, name)) {
      if (hook.once) this.removeById(this.filters, name, hook.id);
      current = await (hook.callback as FilterCallback)(current);
    }
    return current as T;
  }

  has(name: string): boolean {
    return this.actions.has(name) || this.filters.has(name);
  }

  hasAction(name: string): boolean {
    return (this.actions.get(name)?.length ?? 0) > 0;
  }

  hasFilter(name: string): boolean {
    return (this.filters.get(name)?.length ?? 0) > 0;
  }

  /** Number of hooks registered for `name` (actions + filters). */
  listenerCount(name: string): number {
    return (this.actions.get(name)?.length ?? 0) + (this.filters.get(name)?.length ?? 0);
  }

  /** Removes every hook of `name`, or only those using `callback`. */
  remove(name: string, callback?: ActionCallback | FilterCallback): void {
    for (const registry of [this.actions, this.filters]) {
      const hooks = registry.get(name);
      if (!hooks) continue;
      const kept = callback ? hooks.filter((hook) => hook.callback !== callback) : [];
      if (kept.length > 0) registry.set(name, kept);
      else registry.delete(name);
    }
  }

  /** Removes every registered hook. */
  clear(): void {
    this.actions.clear();
    this.filters.clear();
  }

  private register(
    registry: Map<string, RegisteredHook[]>,
    name: string,
    callback: ActionCallback | FilterCallback,
    options: HookOptions,
  ): Unhook {
    if (!name.trim()) throw new Error('Nama hook tidak boleh kosong.');
    const hook: RegisteredHook = {
      id: this.nextId++,
      priority: options.priority ?? DEFAULT_PRIORITY,
      once: options.once ?? false,
      callback,
    };
    const hooks = registry.get(name) ?? [];
    hooks.push(hook);
    hooks.sort((a, b) => a.priority - b.priority || a.id - b.id);
    registry.set(name, hooks);
    return () => this.removeById(registry, name, hook.id);
  }

  private snapshot(registry: Map<string, RegisteredHook[]>, name: string): RegisteredHook[] {
    // Copy so hooks registered while running are not executed in the same pass.
    return [...(registry.get(name) ?? [])];
  }

  private removeById(registry: Map<string, RegisteredHook[]>, name: string, id: number): void {
    const hooks = registry.get(name);
    if (!hooks) return;
    const kept = hooks.filter((hook) => hook.id !== id);
    if (kept.length > 0) registry.set(name, kept);
    else registry.delete(name);
  }
}

export function createHooks(): HookRegistry {
  return new HookRegistry();
}
