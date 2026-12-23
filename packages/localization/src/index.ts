/**
 * @quoravel/localization
 *
 * Locale-aware formatting built on the platform `Intl` APIs: numbers,
 * currencies, dates, relative time, lists and plurals. Works in browsers and
 * on the server without extra dependencies.
 */

export interface LocaleOptions {
  /** BCP 47 tag, e.g. `id-ID`. */
  locale: string;
  /** Used when `locale` is not supported by the runtime. */
  fallbackLocale?: string;
  /** Default time zone for date formatting. */
  timeZone?: string;
}

export type PluralType = 'cardinal' | 'ordinal';

export interface PluralOptions {
  type?: PluralType;
}

export interface Localizer {
  readonly locale: string;
  number(value: number, options?: Intl.NumberFormatOptions): string;
  currency(value: number, currency: string, options?: Intl.NumberFormatOptions): string;
  date(value: Date | number, options?: Intl.DateTimeFormatOptions): string;
  relativeTime(
    value: number,
    unit: Intl.RelativeTimeFormatUnit,
    options?: Intl.RelativeTimeFormatOptions,
  ): string;
  list(items: readonly string[], options?: Intl.ListFormatOptions): string;
  plural(value: number, options?: PluralOptions): string;
}

export function createLocalizer(options: LocaleOptions): Localizer {
  const { locale, fallbackLocale, timeZone } = options;

  const run = <T>(task: (tag: string) => T): T => {
    try {
      return task(locale);
    } catch (error) {
      if (fallbackLocale === undefined || fallbackLocale === locale) throw error;
      return task(fallbackLocale);
    }
  };

  return {
    locale,
    number(value, formatOptions) {
      return run((tag) => new Intl.NumberFormat(tag, formatOptions).format(value));
    },
    currency(value, currency, formatOptions) {
      return run((tag) =>
        new Intl.NumberFormat(tag, {
          style: 'currency',
          currency,
          ...(formatOptions ?? {}),
        }).format(value),
      );
    },
    date(value, formatOptions) {
      const resolved: Intl.DateTimeFormatOptions = { ...(formatOptions ?? {}) };
      if (timeZone !== undefined && resolved.timeZone === undefined) resolved.timeZone = timeZone;
      return run((tag) => new Intl.DateTimeFormat(tag, resolved).format(value));
    },
    relativeTime(value, unit, formatOptions) {
      return run((tag) => new Intl.RelativeTimeFormat(tag, formatOptions).format(value, unit));
    },
    list(items, formatOptions) {
      return run((tag) => new Intl.ListFormat(tag, formatOptions).format(items));
    },
    plural(value, pluralOptions) {
      return run((tag) => new Intl.PluralRules(tag, pluralOptions).select(value));
    },
  };
}
