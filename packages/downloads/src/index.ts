/**
 * @quoravel/downloads
 *
 * Download management: describe a downloadable payload, derive its
 * response headers and expose it as a Blob for browser or server.
 */

export type DownloadContent = Blob | string | Uint8Array;

export interface DownloadOptions {
  /** Suggested filename including extension. */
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

export function mimeTypeOf(filename: string): string {
  const extension = filename.slice(filename.lastIndexOf('.') + 1).toLowerCase();
  return MIME_BY_EXTENSION[extension] ?? 'application/octet-stream';
}

export function toBlob(content: DownloadContent, mimeType: string): Blob {
  if (content instanceof Blob) return content;
  if (typeof content === 'string') return new Blob([content], { type: mimeType });
  return new Blob([Uint8Array.from(content).buffer], { type: mimeType });
}

/** Builds a `Content-Disposition` header with an ASCII fallback and UTF-8 name. */
export function contentDisposition(
  filename: string,
  disposition: 'attachment' | 'inline' = 'attachment',
): string {
  const fallback = filename.replace(/["\\\r\n]/g, '_');
  return `${disposition}; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

export class Download {
  readonly filename: string;
  readonly mimeType: string;
  readonly disposition: 'attachment' | 'inline';
  private readonly content: DownloadContent;

  constructor(content: DownloadContent, options: DownloadOptions) {
    this.content = content;
    this.filename = options.filename;
    this.mimeType = options.mimeType ?? mimeTypeOf(options.filename);
    this.disposition = options.disposition ?? 'attachment';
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
