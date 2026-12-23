/**
 * @quoravel/downloads
 *
 * Download management: describe a downloadable payload, derive response
 * headers and expose it as a Blob for browser or server adapters.
 */

export type DownloadContent = Blob | string | Uint8Array;

export interface DownloadOptions {
  /** Suggested filename including extension (a basename, not a path). */
  filename: string;
  /** MIME type; inferred from the filename when omitted. */
  mimeType?: string;
  /** `attachment` (default) or `inline`. */
  disposition?: 'attachment' | 'inline';
}

export interface DownloadDescriptor {
  filename: string;
  mimeType: string;
  size: number;
  headers: Record<string, string>;
}

const MIME_BY_EXTENSION: Record<string, string> = {
  txt: 'text/plain; charset=utf-8',
  csv: 'text/csv; charset=utf-8',
  json: 'application/json',
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  mp4: 'video/mp4',
  mp3: 'audio/mpeg',
  zip: 'application/zip',
};

function hasControlCharacters(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

function validateFilename(filename: string): void {
  if (typeof filename !== 'string' || !filename.trim()) {
    throw new TypeError('Nama berkas unduhan tidak boleh kosong.');
  }
  if (filename === '.' || filename === '..' || filename.includes('/') || filename.includes('\\')) {
    throw new TypeError('Nama berkas unduhan harus berupa nama berkas, bukan path.');
  }
  if (hasControlCharacters(filename)) {
    throw new TypeError('Nama berkas unduhan tidak boleh mengandung karakter kontrol.');
  }
}

function validateMimeType(mimeType: string): void {
  if (typeof mimeType !== 'string' || !mimeType.trim() || hasControlCharacters(mimeType)) {
    throw new TypeError('MIME type tidak valid.');
  }
}

export function mimeTypeOf(filename: string): string {
  validateFilename(filename);
  const extension = filename.slice(filename.lastIndexOf('.') + 1).toLowerCase();
  return MIME_BY_EXTENSION[extension] ?? 'application/octet-stream';
}

export function toBlob(content: DownloadContent, mimeType: string): Blob {
  validateMimeType(mimeType);
  if (content instanceof Blob) return new Blob([content], { type: mimeType });
  if (typeof content === 'string') return new Blob([content], { type: mimeType });
  if (content instanceof Uint8Array) {
    return new Blob([Uint8Array.from(content).buffer], { type: mimeType });
  }
  throw new TypeError('Konten unduhan harus berupa Blob, string, atau Uint8Array.');
}

/** Builds a safe Content-Disposition value with ASCII and UTF-8 filenames. */
export function contentDisposition(
  filename: string,
  disposition: 'attachment' | 'inline' = 'attachment',
): string {
  validateFilename(filename);
  if (disposition !== 'attachment' && disposition !== 'inline') {
    throw new TypeError('Disposition harus attachment atau inline.');
  }
  const fallback = filename.replace(/[^\x20-\x7e]|["\\]/g, '_') || 'download';
  const encoded = encodeURIComponent(filename).replace(/[!'()*]/g, (character) =>
    `%${character.charCodeAt(0).toString(16).toUpperCase()}`);
  return `${disposition}; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}

export class Download {
  readonly filename: string;
  readonly mimeType: string;
  readonly disposition: 'attachment' | 'inline';
  private readonly content: DownloadContent;

  constructor(content: DownloadContent, options: DownloadOptions) {
    if (!options || typeof options !== 'object') {
      throw new TypeError('Opsi unduhan wajib diberikan.');
    }
    validateFilename(options.filename);
    this.filename = options.filename;
    this.mimeType = options.mimeType ?? mimeTypeOf(options.filename);
    validateMimeType(this.mimeType);
    this.disposition = options.disposition ?? 'attachment';
    if (this.disposition !== 'attachment' && this.disposition !== 'inline') {
      throw new TypeError('Disposition harus attachment atau inline.');
    }
    if (!(content instanceof Blob) && typeof content !== 'string' && !(content instanceof Uint8Array)) {
      throw new TypeError('Konten unduhan harus berupa Blob, string, atau Uint8Array.');
    }
    this.content = content;
  }

  get blob(): Blob {
    return toBlob(this.content, this.mimeType);
  }

  async bytes(): Promise<Uint8Array> {
    return new Uint8Array(await this.blob.arrayBuffer());
  }

  async text(): Promise<string> {
    return this.blob.text();
  }

  async describe(): Promise<DownloadDescriptor> {
    const blob = this.blob;
    return {
      filename: this.filename,
      mimeType: this.mimeType,
      size: blob.size,
      headers: {
        'Content-Type': this.mimeType,
        'Content-Length': String(blob.size),
        'Content-Disposition': contentDisposition(this.filename, this.disposition),
      },
    };
  }
}

/** Keeps named downloads so a route can look them up by key. */
export class DownloadManager {
  private readonly items = new Map<string, Download>();

  register(key: string, download: Download): void {
    if (typeof key !== 'string' || !key.trim()) {
      throw new TypeError('Key unduhan tidak boleh kosong.');
    }
    if (!(download instanceof Download)) {
      throw new TypeError('Nilai yang didaftarkan harus berupa Download.');
    }
    this.items.set(key, download);
  }

  get(key: string): Download | undefined {
    return this.items.get(key);
  }

  async headers(key: string): Promise<Record<string, string> | undefined> {
    const download = this.items.get(key);
    return download ? (await download.describe()).headers : undefined;
  }

  remove(key: string): boolean {
    return this.items.delete(key);
  }

  keys(): string[] {
    return [...this.items.keys()];
  }
}
