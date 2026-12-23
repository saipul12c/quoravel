/**
 * @quoravel/theme
 *
 * Theme registry and resolution for light, dark and system modes. Produces
 * CSS custom properties and is safe to import on the server.
 */

export type ThemeMode = 'light' | 'dark' | 'system';

export type ThemeTokens = Record<string, string>;

export interface Theme {
  /** Unique name, e.g. `brand-dark`. */
  name: string;
  /** Mode the theme is designed for. */
  mode: Exclude<ThemeMode, 'system'>;
  tokens: ThemeTokens;
}

export interface ThemeChange {
  theme: Theme;
  mode: ThemeMode;
  resolved: 'light' | 'dark';
  previous: Theme | undefined;
}

export type ThemeListener = (change: ThemeChange) => void;

export interface ThemeManagerOptions {
  themes?: readonly Theme[];
  initialMode?: ThemeMode;
  /** Dark preference reported by the platform when mode is `system`. */
  prefersDark?: boolean;
}

function findTheme(themes: readonly Theme[], mode: 'light' | 'dark'): Theme | undefined {
  return themes.find((theme) => theme.mode === mode);
}

export class ThemeManager {
  private readonly themes = new Map<string, Theme>();
  private readonly listeners = new Set<ThemeListener>();
  private mode: ThemeMode;
  private prefersDark: boolean;
  private active: Theme | undefined;

  constructor(options: ThemeManagerOptions = {}) {
    for (const theme of options.themes ?? []) this.themes.set(theme.name, theme);
    this.mode = options.initialMode ?? 'system';
    this.prefersDark = options.prefersDark ?? false;
    this.active = this.resolve();
  }

  get currentMode(): ThemeMode {
    return this.mode;
  }

  get resolvedMode(): 'light' | 'dark' {
    if (this.mode === 'system') return this.prefersDark ? 'dark' : 'light';
    return this.mode;
  }

  get current(): Theme | undefined {
    return this.active;
  }

  register(theme: Theme): void {
    this.themes.set(theme.name, theme);
  }

  has(name: string): boolean {
    return this.themes.has(name);
  }

  get(name: string): Theme | undefined {
    return this.themes.get(name);
  }

  list(): Theme[] {
    return [...this.themes.values()];
  }

  setMode(mode: ThemeMode): void {
    if (this.mode === mode) return;
    this.mode = mode;
    this.update();
  }

  setPrefersDark(prefersDark: boolean): void {
    if (this.prefersDark === prefersDark) return;
    this.prefersDark = prefersDark;
    if (this.mode === 'system') this.update();
  }

  /** Activates a registered theme by name; the mode follows the theme. */
  activate(name: string): void {
    const theme = this.themes.get(name);
    if (!theme) throw new Error(`Tema "${name}" tidak terdaftar.`);
    this.mode = theme.mode;
    this.update(theme);
  }

  subscribe(listener: ThemeListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** CSS custom properties for the active theme, e.g. `--qv-color-primary`. */
  cssVariables(prefix = 'qv'): Record<string, string> {
    const variables: Record<string, string> = {};
    const theme = this.active;
    if (!theme) return variables;
    for (const [name, value] of Object.entries(theme.tokens)) {
      variables[`--${prefix}-${name.replace(/[.\s_]+/g, '-').toLowerCase()}`] = value;
    }
    return variables;
  }

  private resolve(): Theme | undefined {
    return findTheme(this.list(), this.resolvedMode);
  }

  private update(theme?: Theme): void {
    const previous = this.active;
    const next = theme ?? this.resolve();
    this.active = next;
    if (!next) return;
    for (const listener of this.listeners) {
      listener({ theme: next, mode: this.mode, resolved: this.resolvedMode, previous });
    }
  }
}
