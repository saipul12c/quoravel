import { describe, expect, it } from 'vitest';
import { validateFile } from './index.js';

describe('upload validation', () => {
  const file = new File(['hello'], 'avatar.PNG', { type: 'image/png' });

  it('normalizes allowed extensions', () => {
    expect(validateFile(file, { allowedExtensions: ['PNG'] })).toEqual([]);
  });

  it('rejects invalid size limits and malformed rules', () => {
    expect(() => validateFile(file, { maxSize: -1 })).toThrow(/maxSize/);
    expect(() => validateFile(file, { maxSize: 1.5 })).toThrow(/maxSize/);
    expect(() => validateFile(file, { allowedExtensions: ['.png'] })).toThrow(/allowedExtensions/);
  });

  it('still enforces the configured file size', () => {
    expect(validateFile(file, { maxSize: 2 })).toHaveLength(1);
  });
});
