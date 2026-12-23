import { describe, expect, it } from 'vitest';
import { contentDisposition, Download, DownloadManager, mimeTypeOf, toBlob } from './index.js';

describe('downloads', () => {
  it('infers MIME types and describes a payload', async () => {
    const download = new Download('hello', { filename: 'report.txt' });
    const descriptor = await download.describe();

    expect(descriptor.mimeType).toBe('text/plain; charset=utf-8');
    expect(descriptor.size).toBe(5);
    expect(descriptor.headers['Content-Length']).toBe('5');
    expect(descriptor.headers['Content-Disposition']).toContain('filename="report.txt"');
  });

  it('encodes Unicode filenames and provides an ASCII fallback', () => {
    const header = contentDisposition('résumé 2026.pdf');
    expect(header).toContain('filename="r_sum_ 2026.pdf"');
    expect(header).toContain("filename*=UTF-8''r%C3%A9sum%C3%A9%202026.pdf");
  });

  it('rejects unsafe filenames and header values', () => {
    expect(() => mimeTypeOf('../secret.txt')).toThrow(/path/);
    expect(() => contentDisposition('bad\r\nX-Evil: yes')).toThrow(/karakter kontrol/);
    expect(() => new Download('x', { filename: 'x.txt', mimeType: 'text/plain\r\nX: y' })).toThrow(/MIME/);
    expect(() => new Download('x', { filename: 'x.txt', disposition: 'other' as 'attachment' })).toThrow(/Disposition/);
  });

  it('keeps Blob MIME type consistent with the descriptor', () => {
    const download = new Download(new Blob(['hello'], { type: 'text/plain' }), {
      filename: 'payload.bin',
      mimeType: 'application/octet-stream',
    });
    expect(download.blob.type).toBe('application/octet-stream');
  });

  it('copies byte input and validates manager keys and values', async () => {
    const bytes = new Uint8Array([1, 2, 3]);
    const blob = toBlob(bytes, 'application/octet-stream');
    bytes[0] = 9;
    expect([...new Uint8Array(await blob.arrayBuffer())]).toEqual([1, 2, 3]);

    const manager = new DownloadManager();
    const download = new Download('ok', { filename: 'ok.txt' });
    expect(() => manager.register(' ', download)).toThrow(/key/i);
    expect(() => manager.register('ok', {} as Download)).toThrow(/Download/);
    manager.register('ok', download);
    expect(manager.get('ok')).toBe(download);
    expect(manager.remove('ok')).toBe(true);
  });
});
