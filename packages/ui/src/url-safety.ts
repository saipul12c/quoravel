export function isSafeAttributeName(name: string): boolean {
  return /^[A-Za-z_:][A-Za-z0-9:._-]*$/.test(name);
}

export function isSafeTagName(name: string): boolean {
  return /^[A-Za-z][A-Za-z0-9:._-]*$/.test(name);
}

const URL_ATTRIBUTES = new Set([
  'href',
  'src',
  'action',
  'formaction',
  'xlink:href',
  'poster',
  'cite',
  'background',
]);

/**
 * Blocks executable URL schemes and iframe srcdoc content by default.
 * Trusted rich HTML remains available only through the explicit raw() API.
 */
export function isUnsafeUrlAttribute(key: string, value: unknown): boolean {
  const name = key.toLowerCase();
  if (name === 'srcdoc') return true;
  if (!URL_ATTRIBUTES.has(name)) return false;

  // Browsers ignore ASCII whitespace/control characters around URL schemes.
  const normalized = [...String(value).trim()]
    .filter((character) => {
      const code = character.charCodeAt(0);
      return code > 0x20 && code !== 0x7f;
    })
    .join('');
  if (/^(?:javascript|vbscript):/i.test(normalized)) return true;
  if (/^data:/i.test(normalized)) {
    return !(
      name === 'src' &&
      /^data:image\/(?:png|jpeg|gif|webp|avif);base64,/i.test(normalized)
    );
  }
  return false;
}
