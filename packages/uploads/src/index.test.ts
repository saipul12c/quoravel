import { describe, expect, it } from 'vitest';
import { UploadManager, validateFile } from './index.js';

describe('upload validation', () => {
  const file = new File(['hello'], 'avatar.PNG', { type: 'image/png' });

  it('normalizes allowed extensions and MIME types', () => {
    expect(validateFile(file, { allowedExtensions: ['PNG'], allowedTypes: ['IMAGE/PNG'] })).toEqual([]);
  });

  it('rejects invalid size limits and malformed rules', () => {
    expect(() => validateFile(file, { maxSize: -1 })).toThrow(/maxSize/);
    expect(() => validateFile(file, { maxSize: 1.5 })).toThrow(/maxSize/);
    expect(() => validateFile(file, { allowedExtensions: ['.png'] })).toThrow(/allowedExtensions/);
    expect(() => validateFile(file, { allowedTypes: ['image/png\r\nX: y'] })).toThrow(/allowedTypes/);
    expect(() => validateFile(file, { allowedTypes: 'image/png' as unknown as string[] })).toThrow(/array/);
  });

  it('still enforces the configured file size', () => {
    expect(validateFile(file, { maxSize: 2 })).toHaveLength(1);
  });

  it('rejects invalid File values and unsafe form field names', () => {
    expect(() => validateFile(null as unknown as File)).toThrow(/File/);
    const manager = new UploadManager();
    expect(() => manager.add(file, 'avatar\r\nX: y')).toThrow(/field/);
  });

  it('collects files and creates FormData with the requested field', () => {
    const manager = new UploadManager();
    manager.add(file, 'avatar');
    expect(manager.all()).toHaveLength(1);
    expect(manager.valid({ allowedTypes: ['image/png'] })).toHaveLength(1);
    expect(manager.invalid({ maxSize: 1 })).toHaveLength(1);
    expect(manager.toFormData().get('avatar')).toMatchObject({ name: 'avatar.PNG', type: 'image/png' });
  });
});
