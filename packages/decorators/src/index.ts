/**
 * @quoravel/decorators
 *
 * Factories for standard (TC39 stage 3) class and method decorators.
 * Every factory can record what it decorated and run an optional effect,
 * so consumers avoid repeating decorator boilerplate.
 */
export type DecoratorKind = 'class' | 'method';
export interface ClassDecoratorContextLike {
  readonly kind: 'class';
  readonly name: string | undefined;
  addInitializer(initializer: () => void): void;
}
export interface MethodDecoratorContextLike {
  readonly kind: 'method';
  readonly name: string | symbol;
  readonly static: boolean;
  readonly private: boolean;
  addInitializer(initializer: () => void): void;
}
export type ClassTarget = (abstract new (...args: never[]) => object) & { readonly name: string };
export type MethodTarget = ((...args: never[]) => unknown) & { readonly name: string };
export type DecoratorTarget = ClassTarget | MethodTarget;
export type ClassDecorator = (target: ClassTarget, context: ClassDecoratorContextLike) => void;
export type MethodDecorator = (target: MethodTarget, context: MethodDecoratorContextLike) => void;
export interface DecoratorRecord {
  readonly label: string;
  readonly kind: DecoratorKind;
  readonly target: string;
  readonly at: number;
}
export class DecoratorRegistry {
  private readonly records: DecoratorRecord[] = [];
  add(record: DecoratorRecord): this { this.records.push(record); return this; }
  list(kind?: DecoratorKind): readonly DecoratorRecord[] {
    return kind ? this.records.filter((record) => record.kind === kind) : [...this.records];
  }
  count(kind?: DecoratorKind): number { return this.list(kind).length; }
  clear(): void { this.records.length = 0; }
}
export function describeTarget(target: DecoratorTarget): string {
  return target.name || '<anonymous>';
}
export interface DecoratorOptions {
  readonly registry?: DecoratorRegistry;
  readonly onApply?: (target: DecoratorTarget) => void;
}
export function classDecorator(label: string, options: DecoratorOptions = {}): ClassDecorator {
  return (target) => {
    options.registry?.add({ label, kind: 'class', target: describeTarget(target), at: Date.now() });
    options.onApply?.(target);
  };
}
export function methodDecorator(label: string, options: DecoratorOptions = {}): MethodDecorator {
  return (target) => {
    options.registry?.add({ label, kind: 'method', target: describeTarget(target), at: Date.now() });
    options.onApply?.(target);
  };
}
/** Combines several class decorators into one. */
export function compose(...decorators: ClassDecorator[]): ClassDecorator {
  return (target, context) => { for (const decorator of decorators) decorator(target, context); };
}
