/**
 * @quoravel/design-system
 *
 * Design tokens plus helpers to expose them as CSS custom properties.
 * Framework-agnostic, so it can be used on the server and in the browser.
 */

export type TokenValue = string | number;

export interface DesignTokens {
  color: Record<string, string>;
  space: Record<string, number>;
  radius: Record<string, number>;
  fontSize: Record<string, number>;
  fontWeight: Record<string, number>;
  shadow: Record<string, string>;
}

export type TokenGroup = keyof DesignTokens;

/** Partial overrides per token group. */
export type TokenOverrides = { [K in TokenGroup]?: DesignTokens[K] };

export interface DesignSystemOptions {
  tokens: DesignTokens;
  /** Prefix for generated CSS custom properties. Default `qv`. */
  prefix?: string;
}

export interface DesignSystem {
  readonly tokens: DesignTokens;
  token(group: TokenGroup, name: string): TokenValue | undefined;
  cssVar(group: TokenGroup, name: string): string;
  cssVariables(): Record<string, string>;
  spacing(steps: number): number;
  merge(overrides: TokenOverrides): DesignSystem;
}

const DEFAULT_PREFIX = 'qv';
const DEFAULT_SPACING = 4;

function kebab(value: string): string {
  return value
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/[\s_]+/g, '-')
    .toLowerCase();
}

function mergeTokens(base: DesignTokens, overrides: TokenOverrides): DesignTokens {
  return {
    color: { ...base.color, ...(overrides.color ?? {}) },
    space: { ...base.space, ...(overrides.space ?? {}) },
    radius: { ...base.radius, ...(overrides.radius ?? {}) },
    fontSize: { ...base.fontSize, ...(overrides.fontSize ?? {}) },
    fontWeight: { ...base.fontWeight, ...(overrides.fontWeight ?? {}) },
    shadow: { ...base.shadow, ...(overrides.shadow ?? {}) },
  };
}

export function createDesignSystem(options: DesignSystemOptions): DesignSystem {
  const prefix = options.prefix ?? DEFAULT_PREFIX;
  const tokens = mergeTokens(options.tokens, {});

  const cssVar = (group: TokenGroup, name: string): string =>
    `--${prefix}-${kebab(group)}-${kebab(name)}`;

  return {
    tokens,
    token(group, name) {
      const groupTokens: Record<string, TokenValue> = tokens[group];
      return groupTokens[name];
    },
    cssVar,
    cssVariables() {
      const variables: Record<string, string> = {};
      for (const group of Object.keys(tokens) as TokenGroup[]) {
        const groupTokens: Record<string, TokenValue> = tokens[group];
        for (const [name, value] of Object.entries(groupTokens)) {
          variables[cssVar(group, name)] = String(value);
        }
      }
      return variables;
    },
    spacing(steps) {
      const base = tokens.space.base ?? DEFAULT_SPACING;
      return base * steps;
    },
    merge(overrides) {
      return createDesignSystem({ ...options, tokens: mergeTokens(tokens, overrides) });
    },
  };
}

/** Small starter palette used by docs and examples. */
export const defaultTokens: DesignTokens = {
  color: {
    background: '#ffffff',
    surface: '#f5f5f5',
    text: '#111827',
    primary: '#2563eb',
    danger: '#dc2626',
  },
  space: { base: 4, xs: 4, sm: 8, md: 16, lg: 24, xl: 32 },
  radius: { sm: 4, md: 8, lg: 12, full: 9999 },
  fontSize: { xs: 12, sm: 14, md: 16, lg: 20, xl: 24 },
  fontWeight: { regular: 400, medium: 500, bold: 700 },
  shadow: {
    sm: '0 1px 2px rgb(0 0 0 / 0.08)',
    md: '0 4px 12px rgb(0 0 0 / 0.12)',
  },
};
