/**
 * @quoravel/uploads
 *
 * Upload management for incoming files: size/type validation,
 * multi-file collections and FormData assembly.
 *
 * Validation is metadata-based only; inspect file signatures and scan content
 * in a trusted server-side storage pipeline before treating uploads as safe.
 */

export interface UploadRule {
  /** Maximum size in bytes. */
  maxSize?: number;
  /** Allowed MIME types, e.g. `image/png`. Empty means any. */
  allowedTypes?: string[];
  /** Allowed extensions without the dot. Empty means any. */
  allowedExtensions?: string[];
}

export interface UploadedFileInfo {
  name: string;
  size: number;
  type: string;
  extension: string;
  lastModified: number;
}

export function extensionOf(name: string): string {
  const index = name.lastIndexOf('.');
  return index === -1 ? '' : name.slice(index + 1).toLowerCase();
}

function validateRule(rule: UploadRule): void {
  if (rule.maxSize !== undefined && (!Number.isSafeInteger(rule.maxSize) || rule.maxSize < 0)) {
    throw new RangeError('maxSize harus berupa bilangan bulat non-negatif.');
  }
  if (rule.allowedTypes?.some((type) => typeof type !== 'string' || !type.trim())) {
    throw new TypeError('allowedTypes tidak boleh berisi nilai kosong.');
  }
  if (rule.allowedExtensions?.some((extension) =>
    typeof extension !== 'string' || !extension.trim() || extension.includes('.'))) {
    throw new TypeError('allowedExtensions harus berisi ekstensi tanpa titik dan tidak kosong.');
  }
}

/** Returns a list of validation errors; an empty list means metadata rules pass. */
export function validateFile(file: File, rule: UploadRule = {}): string[] {
  validateRule(rule);
  const errors: string[] = [];
  if (rule.maxSize !== undefined && file.size > rule.maxSize) {
    errors.push(`Ukuran berkas melebihi batas ${rule.maxSize} byte.`);
  }
  if (rule.allowedTypes && rule.allowedTypes.length > 0 && !rule.allowedTypes.includes(file.type)) {
    errors.push(`Tipe berkas tidak diizinkan: ${file.type || 'tidak diketahui'}.`);
  }
  if (rule.allowedExtensions && rule.allowedExtensions.length > 0) {
    const extension = extensionOf(file.name);
    const allowed = rule.allowedExtensions.map((value) => value.toLowerCase());
    if (!allowed.includes(extension)) {
      errors.push(`Ekstensi berkas tidak diizinkan: ${extension || 'tidak ada'}.`);
    }
  }
  return errors;
}

export class UploadedFile {
  constructor(
    readonly file: File,
    readonly field: string = 'file',
  ) {
    if (!field.trim()) throw new Error('Nama field upload tidak boleh kosong.');
  }

  get info(): UploadedFileInfo {
    return {
      name: this.file.name,
      size: this.file.size,
      type: this.file.type,
      extension: extensionOf(this.file.name),
      lastModified: this.file.lastModified,
    };
  }

  validate(rule: UploadRule = {}): string[] {
    return validateFile(this.file, rule);
  }

  isValid(rule: UploadRule = {}): boolean {
    return this.validate(rule).length === 0;
  }

  async text(): Promise<string> {
    return this.file.text();
  }

  async bytes(): Promise<Uint8Array> {
    return new Uint8Array(await this.file.arrayBuffer());
  }
}

/** Collects files from one or more form fields and validates them together. */
export class UploadManager {
  private readonly files: UploadedFile[] = [];

  add(file: File, field = 'file'): UploadedFile {
    const uploaded = new UploadedFile(file, field);
    this.files.push(uploaded);
    return uploaded;
  }

  all(): UploadedFile[] {
    return [...this.files];
  }

  valid(rule: UploadRule = {}): UploadedFile[] {
    return this.files.filter((uploaded) => uploaded.isValid(rule));
  }

  invalid(rule: UploadRule = {}): UploadedFile[] {
    return this.files.filter((uploaded) => !uploaded.isValid(rule));
  }

  toFormData(): FormData {
    const form = new FormData();
    for (const uploaded of this.files) {
      form.append(uploaded.field, uploaded.file, uploaded.file.name);
    }
    return form;
  }
}
