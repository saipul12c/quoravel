import {
  acquireProjectLock,
  createNodeLifecycleFilePort,
  readOwnershipRegistry,
  sha256Content,
  uninstallComponentInProject,
} from '../../../manifest/src/filesystem.js';
import { planUninstall } from '../../../manifest/src/index.js';
import type { InstalledOwnership } from '../../../manifest/src/index.js';
import type { ParsedArgs } from '../args.js';

export async function removeCommand(args: ParsedArgs): Promise<number> {
  const componentId = args.positionals[0];
  if (!componentId) {
    console.error('Penggunaan: quora remove <component-id> [--dry-run]');
    return 1;
  }
  if (args.flags['dry-run'] === true || args.flags['dry-run'] === 'true') {
    const lock = await acquireProjectLock({ projectRoot: process.cwd() });
    try {
      const port = await createNodeLifecycleFilePort({ projectRoot: process.cwd() });
      const registry = await readOwnershipRegistry(port);
      if (!registry.components.some((item) => item.id === componentId)) throw new Error(`Komponen "${componentId}" tidak terpasang.`);
      const ownership: InstalledOwnership[] = [];
      for (const file of registry.files) {
        const content = await port.read(file.path);
        ownership.push({
          path: file.path,
          owners: file.owners,
          generatedHash: file.generatedHash,
          currentHash: content === null ? 'missing' : await sha256Content(content),
        });
      }
      const plan = planUninstall(componentId, registry.components.map((item) => item.id), ownership);
      console.log(`Dry-run pencopotan ${componentId}:`);
      for (const path of plan.remove) console.log(`  Akan dihapus: ${path}`);
      for (const path of plan.preserveShared) console.log(`  Dipertahankan (shared): ${path}`);
      for (const path of plan.preserveModified) console.log(`  Dipertahankan (berubah/hilang): ${path}`);
      for (const path of plan.unknownOwnership) console.log(`  Kepemilikan tidak diketahui: ${path}`);
      console.log(`Aman: ${plan.safe ? 'ya' : 'tidak'}`);
      return plan.safe ? 0 : 1;
    } finally {
      await lock.release();
    }
  }
  const result = await uninstallComponentInProject({ projectRoot: process.cwd(), componentId });
  console.log(`✔ Komponen ${componentId} dilepas.`);
  for (const path of result.changed) console.log(`  Dihapus: ${path}`);
  for (const path of result.preserved) console.log(`  Dipertahankan (file berubah/dimiliki bersama): ${path}`);
  return 0;
}
