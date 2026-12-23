import { batch, computed, effect, signal } from '@quoravel/ui';
import type { ReadonlySignal, Signal } from '@quoravel/ui';

/**
 * @quoravel/state
 *
 * Fine-grained store built on `@quoravel/ui` signals: per-key signals,
 * computed selectors, watchers, subscriptions and optional persistence.
 * Isomorphic: persistence only touches storage when asked to.
 */

export type { ReadonlySignal, Signal } from '@quoravel/ui';
export { batch } from '@quoravel/ui';

export type SignalState<S extends object> = { [K in keyof S]: Signal<S[K]> };

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface PersistOptions<S extends object> {
  key: string;
  storage?: StorageLike;
  /** Choose what to persist. Defaults to the whole snapshot. */
  pick?: (snapshot: S) => unknown;
  /** Reconcile persisted data with the current snapshot. */
  merge?: (persisted: unknown, current: S) => S;
}

export interface Store<S extends object> {
  readonly signals: SignalState<S>;
  snapshot(): S;
  get<K extends keyof S>(key: K): S[K];
  set<K extends keyof S>(key: K, value: S[K]): void;
  patch(partial: Partial<S>): void;
  reset(): void;
  select<T>(selector: (signals: SignalState<S>) => T): ReadonlySignal<T>;
  watch<T>(
    selector: (signals: SignalState<S>) => T,
    listener: (value: T, previous: T | undefined) => void,
  ): () => void;
  subscribe(listener: (snapshot: S) => void): () => void;
  persist(options: PersistOptions<S>): () => void;
}

function defaultStorage(): StorageLike {
  const candidate = (globalThis as { localStorage?: StorageLike }).localStorage;
  if (!candidate) {
    throw new Error('Storage tidak tersedia; berikan opsi storage secara eksplisit.');
  }
  return candidate;
}

export function createStore<S extends object>(initial: S): Store<S> {
  const keys = Object.keys(initial) as Array<keyof S>;
  const signals = {} as SignalState<S>;
  const listeners = new Set<(snapshot: S) => void>();

  for (const key of keys) {
    (signals as Record<keyof S, Signal<unknown>>)[key] = signal(initial[key]);
  }

  const snapshot = (): S => {
    const result = {} as S;
    for (const key of keys) {
      (result as Record<keyof S, unknown>)[key] = signals[key].value;
    }
    return result;
  };

  const notify = (): void => {
    const value = snapshot();
    for (const listener of [...listeners]) listener(value);
  };

  const write = <K extends keyof S>(key: K, value: S[K]): void => {
    signals[key].value = value;
  };

  const store: Store<S> = {
    signals,

    snapshot,

    get: (key) => signals[key].value,

    set: (key, value) => {
      write(key, value);
      notify();
    },

    patch: (partial) => {
      batch(() => {
        for (const key of Object.keys(partial) as Array<keyof S>) {
          const next = partial[key];
          if (next === undefined) continue;
          write(key, next);
        }
      });
      notify();
    },

    reset: () => {
      batch(() => {
        for (const key of keys) write(key, initial[key]);
      });
      notify();
    },

    select: (selector) => computed(() => selector(signals)),

    watch: <T>(selector: (signals: SignalState<S>) => T, listener: (value: T, previous: T | undefined) => void) => {
      let previous: T | undefined;
      let initialized = false;

      return effect(() => {
        const value = selector(signals);
        if (!initialized) {
          initialized = true;
          previous = value;
          return;
        }
        const old = previous;
        previous = value;
        listener(value, old);
      });
    },

    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    persist: (options) => {
      const storage = options.storage ?? defaultStorage();

      const raw = storage.getItem(options.key);
      if (raw !== null) {
        try {
          const persisted: unknown = JSON.parse(raw);
          const merged = options.merge
            ? options.merge(persisted, snapshot())
            : { ...snapshot(), ...(persisted as Partial<S>) };
          store.patch(merged as Partial<S>);
        } catch {
          // Data persist rusak: abaikan dan lanjut dengan nilai awal.
        }
      }

      const save = (): void => {
        const data = options.pick ? options.pick(snapshot()) : snapshot();
        storage.setItem(options.key, JSON.stringify(data));
      };

      const unsubscribe = store.subscribe(save);
      save();
      return unsubscribe;
    },
  };

  return store;
}

/** Defines a named store factory. */
export function defineStore<S extends object>(id: string, factory: () => S): () => Store<S> {
  if (!id.trim()) throw new Error('Store id tidak boleh kosong.');
  return () => createStore(factory());
}
