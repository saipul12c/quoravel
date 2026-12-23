/**
 * @quoravel/i18n
 *
 * Translator with nested message catalogs, locale fallback and
 * `{placeholder}` interpolation. Framework-agnostic.
 */

export type MessageValue = string | MessageTree;

export interface MessageTree {
  readonly [key: string]: MessageValue;
}

export type Messages = MessageTree;

export type MessageParams = Record<string, string | number>;

export interface TranslatorOptions {
  locale: string;
  messages: Messages;
  fallbackLocale?: string;
  fallbackMessages?: Messages;
}

const DEFAULT_FALLBACK_LOCALE = 'en';

function lookup(messages: Messages, key: string): string | undefined {
  let current: MessageValue | undefined = messages;
  for (const segment of key.split('.')) {
    if (current === undefined || typeof current === 'string') return undefined;
    current = current[segment];
  }
  return typeof current === 'string' ? current : undefined;
}

export function interpolate(template: string, params: MessageParams = {}): string {
  return template.replace(/\{(\w+)\}/g, (match: string, name: string): string => {
    const value = params[name];
    return value === undefined ? match : String(value);
  });
}

function deepMerge(base: Messages, patch: Messages): Messages {
  const result: Record<string, MessageValue> = { ...base };
  for (const [key, value] of Object.entries(patch)) {
    const current = result[key];
    if (typeof value === 'string' || typeof current === 'string' || current === undefined) {
      result[key] = value;
    } else {
      result[key] = deepMerge(current, value);
    }
  }
  return result;
}

export class Translator {
  private readonly catalogs = new Map<string, Messages>();
  private locale: string;
  private readonly fallbackLocale: string;

  constructor(options: TranslatorOptions) {
    this.locale = options.locale;
    this.fallbackLocale = options.fallbackLocale ?? DEFAULT_FALLBACK_LOCALE;
    this.catalogs.set(options.locale, options.messages);
    if (options.fallbackMessages && this.fallbackLocale !== options.locale) {
      this.catalogs.set(this.fallbackLocale, options.fallbackMessages);
    }
  }

  get currentLocale(): string {
    return this.locale;
  }

  setLocale(locale: string): void {
    if (!this.catalogs.has(locale)) throw new Error(`Locale "${locale}" belum terdaftar.`);
    this.locale = locale;
  }

  addMessages(locale: string, messages: Messages): void {
    const existing = this.catalogs.get(locale) ?? {};
    this.catalogs.set(locale, deepMerge(existing, messages));
  }

  has(key: string): boolean {
    return this.resolveKey(key) !== undefined;
  }

  t(key: string, params: MessageParams = {}): string {
    return interpolate(this.resolveKey(key) ?? key, params);
  }

  private resolveKey(key: string): string | undefined {
    const primary = this.catalogs.get(this.locale);
    const fromPrimary = primary ? lookup(primary, key) : undefined;
    if (fromPrimary !== undefined) return fromPrimary;
    if (this.fallbackLocale === this.locale) return undefined;
    const fallback = this.catalogs.get(this.fallbackLocale);
    return fallback ? lookup(fallback, key) : undefined;
  }
}

export function createTranslator(options: TranslatorOptions): Translator {
  return new Translator(options);
}
