/**
 * @quoravel/accessibility
 *
 * Accessibility helpers: WCAG color contrast, focusable element discovery and
 * a small focus trap. Import-safe on the server; DOM helpers only touch the
 * document when called.
 */

export interface Rgb {
  r: number;
  g: number;
  b: number;
}

export type WcagLevel = 'AA' | 'AAA';
export type WcagSize = 'normal' | 'large';

export function parseHexColor(hex: string): Rgb | undefined {
  const value = hex.trim().replace(/^#/, '');
  const expanded =
    value.length === 3
      ? value
          .split('')
          .map((char) => char + char)
          .join('')
      : value;
  if (!/^[0-9a-f]{6}$/i.test(expanded)) return undefined;
  return {
    r: Number.parseInt(expanded.slice(0, 2), 16),
    g: Number.parseInt(expanded.slice(2, 4), 16),
    b: Number.parseInt(expanded.slice(4, 6), 16),
  };
}

function channelLuminance(channel: number): number {
  const value = channel / 255;
  return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(color: Rgb): number {
  return (
    0.2126 * channelLuminance(color.r) +
    0.7152 * channelLuminance(color.g) +
    0.0722 * channelLuminance(color.b)
  );
}

/** WCAG contrast ratio between two hex colors (3 or 6 digits). */
export function contrastRatio(foreground: string, background: string): number {
  const first = parseHexColor(foreground);
  const second = parseHexColor(background);
  if (!first || !second) throw new Error('Warna harus berupa hex 3 atau 6 digit.');
  const lighter = Math.max(relativeLuminance(first), relativeLuminance(second));
  const darker = Math.min(relativeLuminance(first), relativeLuminance(second));
  return (lighter + 0.05) / (darker + 0.05);
}

export function meetsWcag(ratio: number, level: WcagLevel = 'AA', size: WcagSize = 'normal'): boolean {
  if (level === 'AAA') return ratio >= (size === 'large' ? 4.5 : 7);
  return ratio >= (size === 'large' ? 3 : 4.5);
}

export const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

export function getFocusableElements(root: ParentNode): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)];
}

export interface FocusTrapOptions {
  initialFocus?: HTMLElement;
  /** Return focus to the previously active element on deactivate. Default `true`. */
  returnFocus?: boolean;
}

export interface FocusTrap {
  readonly active: boolean;
  activate(): void;
  deactivate(): void;
}

export function createFocusTrap(container: HTMLElement, options: FocusTrapOptions = {}): FocusTrap {
  let active = false;
  let previouslyFocused: HTMLElement | null = null;

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== 'Tab') return;
    const focusable = getFocusableElements(container);
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (!first || !last) {
      event.preventDefault();
      return;
    }
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  return {
    get active() {
      return active;
    },
    activate() {
      if (active) return;
      active = true;
      previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      (options.initialFocus ?? getFocusableElements(container)[0] ?? container).focus();
      container.addEventListener('keydown', onKeyDown);
    },
    deactivate() {
      if (!active) return;
      active = false;
      container.removeEventListener('keydown', onKeyDown);
      if (options.returnFocus !== false) previouslyFocused?.focus();
    },
  };
}

/** Inline style for content that is visible only to screen readers. */
export const visuallyHidden: Readonly<Record<string, string>> = {
  position: 'absolute',
  width: '1px',
  height: '1px',
  padding: '0',
  margin: '-1px',
  overflow: 'hidden',
  clip: 'rect(0 0 0 0)',
  whiteSpace: 'nowrap',
  border: '0',
};

/** Whether the user asked the platform to reduce motion. */
export function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}
