import { inspectLifecycleProject } from '../../../manifest/src/filesystem.js';

export async function doctorCommand(): Promise<number> {
  const report = await inspectLifecycleProject(process.cwd());
  const issues: string[] = [];
  if (report.lockPresent) issues.push('Lifecycle lock aktif atau tertinggal; periksa .quoravel/lifecycle.lock sebelum operasi mutasi.');
  for (const path of report.modifiedFiles) issues.push(`File dimodifikasi pengguna: ${path}`);
  for (const path of report.missingFiles) issues.push(`File milik komponen hilang: ${path}`);
  if (issues.length) {
    console.error(`Ditemukan ${issues.length} masalah:`);
    for (const issue of issues) console.error(`- ${issue}`);
    return 1;
  }
  console.log(`✔ Project sehat: ${report.registry.components.length} komponen, ${report.registry.files.length} file terlacak.`);
  return 0;
}
