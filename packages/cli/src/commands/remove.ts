import { uninstallComponentInProject } from '@quoravel/manifest';
import type { ParsedArgs } from '../args.js';

export async function removeCommand(args: ParsedArgs): Promise<number> {
  const componentId = args.positionals[0];
  if (!componentId) {
    console.error('Penggunaan: quora remove <component-id>');
    return 1;
  }
  const result = await uninstallComponentInProject({ projectRoot: process.cwd(), componentId });
  console.log(`✔ Komponen ${componentId} dilepas.`);
  for (const path of result.changed) console.log(`  Dihapus: ${path}`);
  for (const path of result.preserved) console.log(`  Dipertahankan (file berubah/dimiliki bersama): ${path}`);
  return 0;
}
