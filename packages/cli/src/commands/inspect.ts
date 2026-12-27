import { inspectLifecycleProject } from '../../../manifest/src/filesystem.js';
import type { ParsedArgs } from '../args.js';

export async function inspectCommand(args: ParsedArgs): Promise<number> {
  const report = await inspectLifecycleProject(process.cwd());
  if (args.flags.json === true || args.flags.json === 'true') {
    console.log(JSON.stringify(report, null, 2));
    return 0;
  }
  console.log('Quoravel project inspection');
  console.log(`Root: ${report.projectRoot}`);
  console.log(`Komponen terpasang: ${report.registry.components.length}`);
  for (const component of report.registry.components) {
    const capabilities = component.provides?.length ? ` (capabilities: ${component.provides.join(', ')})` : '';
    console.log(`  - ${component.id}@${component.version}${capabilities}`);
  }
  console.log(`File terlacak: ${report.registry.files.length}`);
  console.log(`File berubah: ${report.modifiedFiles.length}`);
  console.log(`File hilang: ${report.missingFiles.length}`);
  console.log(`Lifecycle lock: ${report.lockPresent ? 'aktif' : 'tidak ada'}`);
  return 0;
}
