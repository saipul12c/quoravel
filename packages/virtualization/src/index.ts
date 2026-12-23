/**
 * @quoravel/virtualization
 *
 * Windowed list calculations for virtual scrolling. Pure math: give it the
 * item count, sizes and scroll offset and it returns the visible slice.
 */

export interface VirtualItem {
  index: number;
  /** Offset from the start of the scroll content, in pixels. */
  start: number;
  size: number;
  end: number;
}

export interface VirtualizerOptions {
  itemCount: number;
  /** Fixed item size in pixels, or a function for variable sizes. */
  itemSize: number | ((index: number) => number);
  /** Visible viewport size in pixels. */
  viewportSize: number;
  /** Extra items rendered before and after the viewport. Default `2`. */
  overscan?: number;
  /** Scroll offset in pixels. Default `0`. */
  scrollOffset?: number;
}

export interface VirtualWindow {
  startIndex: number;
  endIndex: number;
  items: VirtualItem[];
  totalSize: number;
  offset: number;
}

interface ResolvedOptions {
  itemCount: number;
  itemSize: number | ((index: number) => number);
  viewportSize: number;
  overscan: number;
  scrollOffset: number;
}

function sizeAt(itemSize: VirtualizerOptions['itemSize'], index: number): number {
  return typeof itemSize === 'function' ? Math.max(0, itemSize(index)) : Math.max(0, itemSize);
}

/** Last index whose start offset is still <= `target`. */
function findIndex(offsets: readonly number[], target: number): number {
  let low = 0;
  let high = Math.max(0, offsets.length - 2);
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if ((offsets[middle] ?? 0) <= target) low = middle;
    else high = middle - 1;
  }
  return low;
}

export function computeVirtualWindow(options: VirtualizerOptions): VirtualWindow {
  const count = Math.max(0, Math.trunc(options.itemCount));
  const overscan = Math.max(0, Math.trunc(options.overscan ?? 2));
  const viewport = Math.max(0, options.viewportSize);
  const scrollOffset = Math.max(0, options.scrollOffset ?? 0);
  if (count === 0) {
    return { startIndex: 0, endIndex: -1, items: [], totalSize: 0, offset: 0 };
  }

  // Prefix offsets support variable-sized items via binary search.
  const offsets: number[] = new Array<number>(count + 1).fill(0);
  for (let index = 0; index < count; index += 1) {
    offsets[index + 1] = (offsets[index] ?? 0) + sizeAt(options.itemSize, index);
  }

  const totalSize = offsets[count] ?? 0;
  const clampedOffset = Math.min(scrollOffset, Math.max(0, totalSize - viewport));
  const firstVisible = findIndex(offsets, clampedOffset);
  const lastVisible = findIndex(offsets, clampedOffset + viewport);
  const startIndex = Math.max(0, firstVisible - overscan);
  const endIndex = Math.min(count - 1, lastVisible + overscan);

  const items: VirtualItem[] = [];
  for (let index = startIndex; index <= endIndex; index += 1) {
    const start = offsets[index] ?? 0;
    const end = offsets[index + 1] ?? start;
    items.push({ index, start, size: end - start, end });
  }

  return { startIndex, endIndex, items, totalSize, offset: clampedOffset };
}

export class Virtualizer {
  private options: ResolvedOptions;

  constructor(options: VirtualizerOptions) {
    this.options = {
      itemCount: options.itemCount,
      itemSize: options.itemSize,
      viewportSize: options.viewportSize,
      overscan: options.overscan ?? 2,
      scrollOffset: options.scrollOffset ?? 0,
    };
  }

  get window(): VirtualWindow {
    return computeVirtualWindow(this.options);
  }

  update(options: Partial<VirtualizerOptions>): VirtualWindow {
    this.options = {
      itemCount: options.itemCount ?? this.options.itemCount,
      itemSize: options.itemSize ?? this.options.itemSize,
      viewportSize: options.viewportSize ?? this.options.viewportSize,
      overscan: options.overscan ?? this.options.overscan,
      scrollOffset: options.scrollOffset ?? this.options.scrollOffset,
    };
    return this.window;
  }

  scrollTo(offset: number): VirtualWindow {
    return this.update({ scrollOffset: offset });
  }

  scrollToIndex(index: number): VirtualWindow {
    const target = Math.max(0, Math.trunc(index));
    const view = this.window;
    const item = view.items.find((candidate) => candidate.index === target);
    if (item) return this.scrollTo(item.start);
    // Outside the rendered window: approximate with the average item size.
    const average = view.totalSize / Math.max(1, this.options.itemCount);
    return this.scrollTo(target * average);
  }
}
