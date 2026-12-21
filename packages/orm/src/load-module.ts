/**
 * Loads an optional peer dependency without a static import, so TypeScript and
 * bundlers do not try to resolve packages that may not be installed.
 */
export async function loadOptionalModule<T>(specifier: string): Promise<T> {
  return (await import(specifier)) as T;
}
