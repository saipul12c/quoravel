import { readOwnershipRegistry, createNodeLifecycleFilePort } from '../../../manifest/src/filesystem.js';

export async function listComponentsCommand(): Promise<number> {
  const port = await createNodeLifecycleFilePort({ projectRoot: process.cwd() });
  const registry = await readOwnershipRegistry(port);
  if (registry.components.length === 0) {
    console.log('Belum ada komponen Quoravel yang terpasang.');
    return 0;
  }
  console.log(`Komponen terpasang (${registry.components.length}):`);
  for (const component of [...registry.components].sort((a, b) => a.id.localeCompare(b.id))) {
    const ownedFiles = registry.files.filter((file) => file.owners.includes(component.id)).length;
    const capabilities = component.provides?.length ? ` — provides: ${component.provides.join(', ')}` : '';
    console.log(`- ${component.id}@${component.version} — ${ownedFiles} file${capabilities}`);
  }
  return 0;
}
