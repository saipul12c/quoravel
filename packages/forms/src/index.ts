import { computed, signal } from '@quoravel/ui';
import type { ReadonlySignal, Signal } from '@quoravel/ui';
import type { Schema, ValidationIssue } from '@quoravel/validation';

/**
 * @quoravel/forms
 *
 * Reactive form state built on signals plus schema validation from
 * `@quoravel/validation`: values, per-field errors, touched/dirty tracking,
 * submit state and DOM binding helpers that never touch `document` at import
 * time (SSR-safe).
 */

export type ValidateOn = 'input' | 'blur' | 'submit';

export interface FormOptions<T extends Record<string, unknown>> {
  initial: T;
  schema?: Schema<T>;
  validateOn?: ValidateOn;
  onSubmit?: (values: T) => void | Promise<void>;
}

export interface BoundField<T> {
  name: string;
  value: T;
  error: string | null;
  onInput: (event: Event) => void;
  onBlur: () => void;
}

export interface FormField<T, K extends keyof T> {
  value(): T[K];
  set(value: T[K]): void;
  error(): string | null;
  touched(): boolean;
  bind(): BoundField<T[K]>;
}

export interface Form<T extends Record<string, unknown>> {
  readonly values: Signal<T>;
  readonly errors: ReadonlySignal<Record<string, string[]>>;
  readonly issues: ReadonlySignal<ValidationIssue[]>;
  readonly submitting: ReadonlySignal<boolean>;
  readonly dirty: ReadonlySignal<boolean>;
  field<K extends keyof T>(name: K): FormField<T, K>;
  validate(): boolean;
  submit(): Promise<boolean>;
  reset(next?: T): void;
  setValues(partial: Partial<T>): void;
  setErrors(errors: Record<string, string[]>): void;
}

interface FieldTarget {
  value?: unknown;
  checked?: unknown;
  type?: unknown;
}

export function createForm<T extends Record<string, unknown>>(options: FormOptions<T>): Form<T> {
  const initial: T = { ...options.initial };
  const values = signal<T>({ ...initial });
  const errors = signal<Record<string, string[]>>({});
  const issues = signal<ValidationIssue[]>([]);
  const touched = signal<Set<keyof T>>(new Set<keyof T>());
  const submitting = signal(false);

  const dirty = computed(() => JSON.stringify(values.value) !== JSON.stringify(initial));

  const validate = (): boolean => {
    if (!options.schema) return true;

    const result = options.schema.validate(values.value);
    if (result.ok) {
      errors.value = {};
      issues.value = [];
      return true;
    }

    errors.value = result.fields;
    issues.value = result.errors;
    return false;
  };

  const setValue = <K extends keyof T>(name: K, value: T[K]): void => {
    values.value = { ...values.value, [name]: value } as T;
    if (options.validateOn === 'input') validate();
  };

  const markTouched = <K extends keyof T>(name: K): void => {
    if (!touched.value.has(name)) {
      const next = new Set(touched.value);
      next.add(name);
      touched.value = next;
    }
    if (options.validateOn === 'blur') validate();
  };

  const field = <K extends keyof T>(name: K): FormField<T, K> => ({
    value: () => values.value[name],
    set: (value) => setValue(name, value),
    error: () => errors.value[String(name)]?.[0] ?? null,
    touched: () => touched.value.has(name),
    bind: () => ({
      name: String(name),
      value: values.value[name],
      error: errors.value[String(name)]?.[0] ?? null,
      onInput: (event: Event) => {
        const target = event.target as unknown as FieldTarget | null;
        const raw = target?.type === 'checkbox' ? target.checked : target?.value;
        setValue(name, raw as T[K]);
      },
      onBlur: () => markTouched(name),
    }),
  });

  const submit = async (): Promise<boolean> => {
    if (submitting.value) return false;
    if (!validate()) return false;

    submitting.value = true;
    try {
      await options.onSubmit?.(values.value);
      return true;
    } finally {
      submitting.value = false;
    }
  };

  const reset = (next?: T): void => {
    values.value = next ? { ...next } : { ...initial };
    errors.value = {};
    issues.value = [];
    touched.value = new Set<keyof T>();
  };

  const setValues = (partial: Partial<T>): void => {
    values.value = { ...values.value, ...partial };
  };

  const setErrors = (next: Record<string, string[]>): void => {
    errors.value = next;
  };

  return {
    values,
    errors,
    issues,
    submitting,
    dirty,
    field,
    validate,
    submit,
    reset,
    setValues,
    setErrors,
  };
}
