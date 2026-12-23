/**
 * @quoravel/uploads
 *
 * Upload management for incoming files: size/type validation,
 * multi-file collections and FormData assembly.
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

/** Returns a list of validation errors; an empty list means the file is valid. */
export function validateFile(file: File, rule: UploadRule = {}): string[] {
  const errors: string[] = [];
  if (rule.maxSize !== undefined && file.size > rule.maxSize) {
    errors.push(`Ukuran berkas melebihi batas ${rule.maxSize} byte.`);
  }
  if (rule.allowedTypes && rule.allowedTypes.length > 0 && !rule.allowedTypes.includes(file.type)) {
    errors.push(`Tipe berkas tidak diizinkan: ${file.type || 'tidak diketahui'}.`);
  }
  if (rule.allowedExtensions && rule.allowedExtensions.length > 0) {
    const extension = extensionOf(file.name);
    if (!rule.allowedExtensions.includes(extension)) {
      errors.push(`Ekstensi berkas tidak diizinkan: ${extension || 'tidak ada'}.`);
    }
  }
  return errors;
}

export class UploadedFile {
  constructor(
    readonly file: File,
    readonly field: string = 'file',
  ) {}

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
