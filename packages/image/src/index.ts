/**
 * @quoravel/image
 *
 * Dependency-free image helpers: MIME sniffing, header-based dimension
 * parsing and contain/cover size calculations.
 */

export interface ImageDimensions {
  width: number;
  height: number;
}

export interface ImageInfo extends ImageDimensions {
  mimeType: string;
}

export type FitMode = 'contain' | 'cover';

interface Signature {
  mime: string;
  bytes: number[];
}

const SIGNATURES: Signature[] = [
  { mime: 'image/png', bytes: [0x89, 0x50, 0x4e, 0x47] },
  { mime: 'image/jpeg', bytes: [0xff, 0xd8, 0xff] },
  { mime: 'image/gif', bytes: [0x47, 0x49, 0x46] },
  { mime: 'image/webp', bytes: [0x52, 0x49, 0x46, 0x46] },
];

/** Detects the image MIME type from the leading magic bytes. */
export function detectMimeType(data: Uint8Array): string {
  for (const signature of SIGNATURES) {
    if (signature.bytes.every((byte, index) => data[index] === byte)) return signature.mime;
  }
  return 'application/octet-stream';
}

/** Reads PNG, GIF, WebP (VP8X) or JPEG dimensions from the header. */
export function parseDimensions(data: Uint8Array): ImageDimensions | null {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const mime = detectMimeType(data);

  if (mime === 'image/png' && data.byteLength >= 24) {
    return { width: view.getUint32(16), height: view.getUint32(20) };
  }
  if (mime === 'image/gif' && data.byteLength >= 10) {
    return { width: view.getUint16(6, true), height: view.getUint16(8, true) };
  }
  if (mime === 'image/webp' && data.byteLength >= 30) {
    const chunk = String.fromCharCode(...data.subarray(12, 16));
    if (chunk === 'VP8X') {
      const width = 1 + (view.getUint8(24) | (view.getUint8(25) << 8) | (view.getUint8(26) << 16));
      const height = 1 + (view.getUint8(27) | (view.getUint8(28) << 8) | (view.getUint8(29) << 16));
      return { width, height };
    }
  }
  if (mime === 'image/jpeg') return parseJpeg(data);
  return null;
}

function parseJpeg(data: Uint8Array): ImageDimensions | null {
  let offset = 2; // skip SOI
  while (offset + 9 < data.byteLength) {
    if (data[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = data[offset + 1] ?? 0;
    if (marker === 0xda) return null; // start of scan: no more headers
    const length = ((data[offset + 2] ?? 0) << 8) | (data[offset + 3] ?? 0);
    const isStartOfFrame =
      marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isStartOfFrame) {
      const height = ((data[offset + 5] ?? 0) << 8) | (data[offset + 6] ?? 0);
      const width = ((data[offset + 7] ?? 0) << 8) | (data[offset + 8] ?? 0);
      return { width, height };
    }
    offset += 2 + length;
  }
  return null;
}

/** Scales `input` into `target`, preserving the aspect ratio. */
export function fit(input: ImageDimensions, target: ImageDimensions, mode: FitMode = 'contain'): ImageDimensions {
  const scale =
    mode === 'cover'
      ? Math.max(target.width / input.width, target.height / input.height)
      : Math.min(target.width / input.width, target.height / input.height);
  return {
    width: Math.max(1, Math.round(input.width * scale)),
    height: Math.max(1, Math.round(input.height * scale)),
  };
}

export function aspectRatio(input: ImageDimensions): number {
  return input.height === 0 ? 0 : input.width / input.height;
}

/** Sniffs a Blob and returns its dimensions and MIME type when decodable. */
export async function inspectImage(blob: Blob): Promise<ImageInfo | null> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const dimensions = parseDimensions(bytes);
  if (!dimensions) return null;
  return { ...dimensions, mimeType: detectMimeType(bytes) };
}
