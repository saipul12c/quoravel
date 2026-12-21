let manifest: Record<string, string> = {};

export function setAssetManifest(next: Record<string, string>): void {
  manifest = next;
}

/** Resolves a build entry (e.g. `client.ts`) to its served URL. */
export function asset(entry: string): string {
  const hashed = manifest[entry];
  if (hashed) return `/assets/${hashed.replace(/^assets\//, '')}`;
  return `/assets/${entry.replace(/\.ts$/, '.js')}`;
}
