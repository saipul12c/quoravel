/**
 * @quoravel/charts
 *
 * Framework-agnostic chart geometry: linear scales, ticks and SVG path
 * builders for line, bar and pie charts. Rendering is left to the UI layer.
 */

export interface Point {
  x: number;
  y: number;
}

export interface ChartPadding {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface ChartArea {
  width: number;
  height: number;
  padding: ChartPadding;
}

export interface ChartDatum {
  label: string;
  value: number;
}

export interface LinearScale {
  (value: number): number;
  domain: readonly [number, number];
  range: readonly [number, number];
  invert(pixel: number): number;
}

export function scaleLinear(
  domain: readonly [number, number],
  range: readonly [number, number],
): LinearScale {
  const [domainMin, domainMax] = domain;
  const [rangeMin, rangeMax] = range;
  const span = domainMax - domainMin;
  const scale = ((value: number): number => {
    if (span === 0) return rangeMin;
    return rangeMin + ((value - domainMin) / span) * (rangeMax - rangeMin);
  }) as LinearScale;
  scale.domain = domain;
  scale.range = range;
  scale.invert = (pixel: number): number => {
    const rangeSpan = rangeMax - rangeMin;
    if (rangeSpan === 0) return domainMin;
    return domainMin + ((pixel - rangeMin) / rangeSpan) * span;
  };
  return scale;
}

export function extent(values: readonly number[]): [number, number] {
  const first = values[0];
  if (first === undefined) return [0, 1];
  let min = first;
  let max = first;
  for (const value of values) {
    if (value < min) min = value;
    if (value > max) max = value;
  }
  return min === max ? [min, min + 1] : [min, max];
}

export function niceTicks(min: number, max: number, count = 5): number[] {
  if (count <= 0 || !Number.isFinite(min) || !Number.isFinite(max) || min > max) return [];
  const span = max - min;
  if (span === 0) return [min];
  const step = 10 ** Math.floor(Math.log10(span / count));
  const error = span / count / step;
  const factor = error >= 7.5 ? 10 : error >= 3 ? 5 : error >= 1.5 ? 2 : 1;
  const niceStep = step * factor;
  const start = Math.ceil(min / niceStep) * niceStep;
  const ticks: number[] = [];
  for (let value = start, guard = 0; value <= max + 1e-9 && guard < 1_000; value += niceStep, guard += 1) {
    ticks.push(Number(value.toFixed(10)));
  }
  return ticks;
}

export function innerSize(area: ChartArea): { width: number; height: number } {
  return {
    width: Math.max(0, area.width - area.padding.left - area.padding.right),
    height: Math.max(0, area.height - area.padding.top - area.padding.bottom),
  };
}

export function buildLinePath(points: readonly Point[]): string {
  const [first, ...rest] = points;
  if (!first) return '';
  const commands = [`M ${first.x} ${first.y}`];
  for (const point of rest) commands.push(`L ${point.x} ${point.y}`);
  return commands.join(' ');
}

export interface BarRect extends Point {
  width: number;
  height: number;
}

export interface BarOptions {
  gap?: number;
  /** Y coordinate of the bar baseline inside the area. Defaults to the inner height. */
  baseline?: number;
}

export function buildBarRects(
  values: readonly number[],
  area: ChartArea,
  options: BarOptions = {},
): BarRect[] {
  if (values.length === 0) return [];
  const { width, height } = innerSize(area);
  const gap = options.gap ?? 4;
  const baseline = options.baseline ?? height;
  const [min, max] = extent(values);
  const y = scaleLinear([Math.min(0, min), max], [height, 0]);
  const slot = width / values.length;
  const barWidth = Math.max(0, slot - gap);
  return values.map((value, index) => {
    const top = y(value);
    return {
      x: area.padding.left + index * slot,
      y: area.padding.top + Math.min(top, baseline),
      width: barWidth,
      height: Math.abs(baseline - top),
    };
  });
}

export interface PieSlice {
  label: string;
  value: number;
  startAngle: number;
  endAngle: number;
  percentage: number;
}

export function buildPieSlices(data: readonly ChartDatum[]): PieSlice[] {
  const total = data.reduce((sum, datum) => sum + Math.max(0, datum.value), 0);
  if (total === 0) return [];
  let angle = 0;
  return data.map((datum) => {
    const value = Math.max(0, datum.value);
    const sweep = (value / total) * Math.PI * 2;
    const slice: PieSlice = {
      label: datum.label,
      value,
      startAngle: angle,
      endAngle: angle + sweep,
      percentage: value / total,
    };
    angle += sweep;
    return slice;
  });
}

export function polarToCartesian(center: Point, radius: number, angle: number): Point {
  return {
    x: center.x + radius * Math.cos(angle),
    y: center.y + radius * Math.sin(angle),
  };
}

export function buildPieSlicePath(center: Point, radius: number, slice: PieSlice): string {
  const start = polarToCartesian(center, radius, slice.startAngle);
  const end = polarToCartesian(center, radius, slice.endAngle);
  const largeArc = slice.endAngle - slice.startAngle > Math.PI ? 1 : 0;
  return `M ${center.x} ${center.y} L ${start.x} ${start.y} A ${radius} ${radius} 0 ${largeArc} 1 ${end.x} ${end.y} Z`;
}
