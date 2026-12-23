/**
 * @quoravel/application
 *
 * Application bootstrap and lifecycle. The application is a small state
 * machine (`created` -> `booting` -> `booted` -> `stopping` -> `stopped`),
 * bootstrap tasks run in priority order, and listeners observe transitions.
 */

export type ApplicationState = 'created' | 'booting' | 'booted' | 'stopping' | 'stopped';

export interface LifecycleEvent {
  readonly from: ApplicationState;
  readonly to: ApplicationState;
  readonly at: number;
}

export type LifecycleListener = (event: LifecycleEvent) => void | Promise<void>;

export interface BootstrapTask {
  readonly name: string;
  /** Lower runs first. Default `10`. */
  readonly priority?: number;
  run(application: Application): void | Promise<void>;
}

const DEFAULT_PRIORITY = 10;

const TRANSITIONS: Record<ApplicationState, readonly ApplicationState[]> = {
  created: ['booting'],
  booting: ['booted', 'stopped'],
  booted: ['stopping'],
  stopping: ['stopped'],
  stopped: [],
};

export class Application {
  readonly name: string;
  private currentState: ApplicationState = 'created';
  private readonly tasks: BootstrapTask[] = [];
  private readonly listeners = new Map<ApplicationState, LifecycleListener[]>();
  private readonly values = new Map<string, unknown>();

  constructor(name: string) {
    if (!name.trim()) throw new Error('Nama aplikasi tidak boleh kosong.');
    this.name = name;
  }

  get state(): ApplicationState {
    return this.currentState;
  }

  /** Adds a bootstrap task; tasks run in priority order on `boot`. */
  task(task: BootstrapTask): this {
    this.tasks.push(task);
    this.tasks.sort((a, b) => (a.priority ?? DEFAULT_PRIORITY) - (b.priority ?? DEFAULT_PRIORITY));
    return this;
  }

  /** Subscribes to a state transition. Returns an unsubscribe function. */
  on(state: ApplicationState, listener: LifecycleListener): () => void {
    const listeners = this.listeners.get(state) ?? [];
    listeners.push(listener);
    this.listeners.set(state, listeners);
    return () => {
      const kept = (this.listeners.get(state) ?? []).filter((item) => item !== listener);
      if (kept.length > 0) this.listeners.set(state, kept);
      else this.listeners.delete(state);
    };
  }

  set<T>(key: string, value: T): this {
    this.values.set(key, value);
    return this;
  }

  get<T>(key: string): T | undefined {
    return this.values.get(key) as T | undefined;
  }

  /** Runs every bootstrap task, then marks the application as booted. */
  async boot(): Promise<this> {
    await this.transition('booting');
    try {
      for (const task of [...this.tasks]) await task.run(this);
      await this.transition('booted');
    } catch (error) {
      await this.stop();
      throw error;
    }
    return this;
  }

  /** Stops a booting or booted application. */
  async stop(): Promise<void> {
    if (this.currentState === 'booted') await this.transition('stopping');
    if (this.currentState !== 'stopped') await this.transition('stopped');
  }

  private async transition(next: ApplicationState): Promise<void> {
    if (!TRANSITIONS[this.currentState].includes(next)) {
      throw new Error(`Transisi "${this.currentState}" -> "${next}" tidak valid.`);
    }
    const event: LifecycleEvent = { from: this.currentState, to: next, at: Date.now() };
    this.currentState = next;
    for (const listener of [...(this.listeners.get(next) ?? [])]) await listener(event);
  }
}

export function createApplication(name: string): Application {
  return new Application(name);
}
