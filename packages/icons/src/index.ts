/**
 * @quoravel/icons
 *
 * SVG icon definitions and a tiny renderer that produces accessible markup.
 * No framework or DOM dependency, so icons can also be rendered on the server.
 */

export interface IconPath {
  /** SVG path data. */
  d: string;
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
}

export interface IconDefaults {
  size?: number;
  color?: string;
  strokeWidth?: number;
}

export interface IconDefinition {
  name: string;
  /** viewBox, e.g. `0 0 24 24`. Default `0 0 24 24`. */
  viewBox?: string;
  paths: readonly IconPath[];
  /** Defaults applied when the renderer does not receive them. */
  defaults?: IconDefaults;
}

export interface RenderIconOptions {
  size?: number;
  color?: string;
  strokeWidth?: number;
  /** Accessible label. Without it the icon is marked as decorative. */
  title?: string;
  className?: string;
}

const DEFAULT_VIEW_BOX = '0 0 24 24';
const DEFAULT_SIZE = 24;

export function escapeAttribute(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function renderIcon(icon: IconDefinition, options: RenderIconOptions = {}): string {
  const size = options.size ?? icon.defaults?.size ?? DEFAULT_SIZE;
  const color = options.color ?? icon.defaults?.color;
  const strokeWidth = options.strokeWidth ?? icon.defaults?.strokeWidth;
  const labeled = options.title !== undefined;

  const attributes = [
    'xmlns="http://www.w3.org/2000/svg"',
    `viewBox="${escapeAttribute(icon.viewBox ?? DEFAULT_VIEW_BOX)}"`,
    `width="${size}"`,
    `height="${size}"`,
    `role="${labeled ? 'img' : 'presentation'}"`,
    `aria-hidden="${labeled ? 'false' : 'true'}"`,
  ];
  if (color !== undefined) attributes.push(`color="${escapeAttribute(color)}"`);
  if (options.className !== undefined) attributes.push(`class="${escapeAttribute(options.className)}"`);

  const parts = [`<svg ${attributes.join(' ')}>`];
  if (options.title !== undefined) parts.push(`<title>${escapeAttribute(options.title)}</title>`);

  for (const path of icon.paths) {
    const fill = path.fill ?? 'none';
    const stroke = path.stroke ?? color ?? (fill === 'none' ? 'currentColor' : undefined);
    const pathAttributes = [`d="${escapeAttribute(path.d)}"`, `fill="${escapeAttribute(fill)}"`];
    if (stroke !== undefined) pathAttributes.push(`stroke="${escapeAttribute(stroke)}"`);
    const width = path.strokeWidth ?? strokeWidth;
    if (width !== undefined) pathAttributes.push(`stroke-width="${width}"`);
    pathAttributes.push('stroke-linecap="round"', 'stroke-linejoin="round"');
    parts.push(`<path ${pathAttributes.join(' ')} />`);
  }

  parts.push('</svg>');
  return parts.join('');
}

export class IconRegistry {
  private readonly icons = new Map<string, IconDefinition>();

  constructor(icons: readonly IconDefinition[] = []) {
    for (const icon of icons) this.register(icon);
  }

  register(icon: IconDefinition): void {
    this.icons.set(icon.name, icon);
  }

  has(name: string): boolean {
    return this.icons.has(name);
  }

  get(name: string): IconDefinition | undefined {
    return this.icons.get(name);
  }

  /** Registered icon names, sorted alphabetically. */
  list(): string[] {
    return [...this.icons.keys()].sort();
  }

  render(name: string, options: RenderIconOptions = {}): string {
    const icon = this.icons.get(name);
    if (!icon) throw new Error(`Ikon "${name}" tidak terdaftar.`);
    return renderIcon(icon, options);
  }
}

export const icons = new IconRegistry();
