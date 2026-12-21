/**
 * Fine-grained reactivity core: `signal`, `computed`, `effect`, `batch`.
 *
 * Every subscriber (effect or computed) tracks the dependency sets it read.
 * Writing a signal marks subscribers dirty; effects are queued and flushed
 * once per batch, computeds are invalidated lazily.
 */

type Dep = Set<Subscriber>;

export interface Owner {
  cleanups: Array<() => void>;
}

let activeSub: Subscriber | undefined;
let activeOwner: Owner | undefined;

abstract class Subscriber implements Owner {
  private deps: Dep[] = [];
  private depSources = new Set<Dep>();
  readonly cleanups: Array<() => void> = [];
  disposed = false;

  constructor(protected readonly fn: () => void) {}

  addCleanup(fn: () => void): void {
    this.cleanups.push(fn);
  }

  track(dep: Dep): void {
    dep.add(this);
    if (!this.depSources.has(dep)) {
      this.depSources.add(dep);
      this.deps.push(dep);
    }
  }

  private cleanupDeps(): void {
    for (const dep of this.deps) dep.delete(this);
    this.deps = [];
    this.depSources.clear();
  }

  run(): void {
    if (this.disposed) return;
    this.runCleanups();
    this.cleanupDeps();

    const prevSub = activeSub;
    const prevOwner = activeOwner;
    activeSub = this;
    activeOwner = this;
    try {
      this.fn();
    } finally {
      activeSub = prevSub;
      activeOwner = prevOwner;
    }
  }

  protected runCleanups(): void {
    for (const fn of this.cleanups.splice(0).reverse()) {
      try {
        fn();
      } catch (error) {
        console.error('[quoravel/ui] cleanup error:', error);
      }
    }
  }

  markDirty(): void {
    // computeds/effects override
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.cleanupDeps();
    this.runCleanups();
  }
}

// ---------------------------------------------------------------------------
// Effects
// ---------------------------------------------------------------------------

const pendingEffects = new Set<Subscriber>();
let batchDepth = 0;
let flushing = false;

class Effect extends Subscriber {
  override markDirty(): void {
    pendingEffects.add(this);
    if (batchDepth === 0) flushEffects();
  }
}

function flushEffects(): void {
  if (flushing) return;
  flushing = true;
  try {
    while (pendingEffects.size > 0) {
      const next = pendingEffects.values().next().value as Subscriber;
      pendingEffects.delete(next);
      next.run();
    }
  } finally {
    flushing = false;
  }
}

export interface Signal<T> {
  value: T;
}

export interface ReadonlySignal<T> {
  readonly value: T;
}

export function signal<T>(initial: T): Signal<T> {
  let value = initial;
  const subscribers = new Set<Subscriber>();

  return {
    get value(): T {
      activeSub?.track(subscribers);
      return value;
    },
    set value(next: T) {
      if (Object.is(next, value)) return;
      value = next;
      for (const subscriber of [...subscribers]) subscriber.markDirty();
    },
  };
}

class Computed<T> extends Subscriber {
  private value!: T;
  private dirty = true;
  private readonly dependents = new Set<Subscriber>();

  constructor(compute: () => T) {
    super(() => {
      this.value = compute();
    });
  }

  read(): T {
    if (activeSub && activeSub !== this) activeSub.track(this.dependents);
    if (this.dirty) {
      this.run();
      this.dirty = false;
    }
    return this.value;
  }

  override markDirty(): void {
    if (this.dirty || this.disposed) return;
    this.dirty = true;
    for (const dependent of [...this.dependents]) dependent.markDirty();
  }
}

/** Derived, cached value: recomputed lazily only when a dependency changes. */
export function computed<T>(compute: () => T): ReadonlySignal<T> {
  const node = new Computed(compute);
  // Seperti effect, computed milik owner aktif agar ikut di-dispose saat
  // komponen unmount (mencegah kebocoran subscriber pada signal panjang umur).
  activeOwner?.cleanups.push(() => node.dispose());
  return {
    get value(): T {
      return node.read();
    },
  };
}

/** Runs `fn` now and again whenever a tracked dependency changes. */
export function effect(fn: () => void): () => void {
  const instance = new Effect(fn);
  activeOwner?.cleanups.push(() => instance.dispose());
  instance.run();
  return () => instance.dispose();
}

/** Groups writes so dependent effects run once at the end. */
export function batch<T>(fn: () => T): T {
  batchDepth++;
  try {
    return fn();
  } finally {
    batchDepth--;
    if (batchDepth === 0) flushEffects();
  }
}

/** Reads signals without subscribing the current computation. */
export function untrack<T>(fn: () => T): T {
  const previous = activeSub;
  activeSub = undefined;
  try {
    return fn();
  } finally {
    activeSub = previous;
  }
}

/** Reads a signal without subscribing. */
export function peek<T>(source: ReadonlySignal<T>): T {
  return untrack(() => source.value);
}

/** Registers a cleanup for the current owner (effect or component). */
export function onCleanup(fn: () => void): void {
  activeOwner?.cleanups.push(fn);
}

export function createOwner(): Owner {
  return { cleanups: [] };
}

export function disposeOwner(owner: Owner): void {
  for (const fn of owner.cleanups.splice(0).reverse()) {
    try {
      fn();
    } catch (error) {
      console.error('[quoravel/ui] owner cleanup error:', error);
    }
  }
}

/** Runs `fn` with `owner` as the cleanup target for effects created inside. */
export function runWithOwner<T>(owner: Owner, fn: () => T): T {
  const previous = activeOwner;
  activeOwner = owner;
  try {
    return fn();
  } finally {
    activeOwner = previous;
  }
}
