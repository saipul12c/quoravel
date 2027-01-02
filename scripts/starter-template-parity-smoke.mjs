import { mkdtemp, mkdir, readdir, readFile, rm } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const temp = await mkdtemp(join(tmpdir(), 'quoravel-starter-template-parity-'));
const tarballDir = join(temp, 'tarballs');
const extractDir = join(temp, 'extracted');
const dedicatedStarters = [
  { generator: 'create-quoravel-admin', starter: 'admin-app' },
  { generator: 'create-quoravel-api', starter: 'api-app' },
  { generator: 'create-quoravel-auth', starter: 'auth-app' },
  { generator: 'create-quoravel-backend', starter: 'backend-app' },
  { generator: 'create-quoravel-blog', starter: 'blog-app' },
  { generator: 'create-quoravel-lms', starter: 'lms-app' },
  { generator: 'create-quoravel-crm', starter: 'crm-app' },
  { generator: 'create-quoravel-ecommerce', starter: 'ecommerce-app' },
  { generator: 'create-quoravel-frontend', starter: 'frontend-app' },
  { generator: 'create-quoravel-saas', starter: 'saas-app' },
  { generator: 'create-quoravel-telwincss', starter: 'telwincss-app' },
];
const ignoredEntries = new Set(['node_modules', 'dist', '.quoravel', '.env', 'database.sqlite']);

async function run(command, args, cwd) {
  await new Promise((resolvePromise, reject) => {
    const child = spawn(command, args, {
      cwd,
      stdio: 'inherit',
      shell: process.platform === 'win32',
    });
    child.once('error', reject);
    child.once('exit', (code, signal) => {
      if (code === 0) resolvePromise();
      else reject(new Error(`${command} ${args.join(' ')} gagal (code=${code}, signal=${signal}).`));
    });
  });
}

async function validateStandaloneScripts(starter, packedTemplate) {
  const manifest = JSON.parse(await readFile(join(packedTemplate, 'package.json'), 'utf8'));
  const expected = { dev: 'quora dev', build: 'quora build' };
  if (manifest.scripts?.migrate) expected.migrate = 'quora migrate';
  if (manifest.scripts?.['migrate:rollback']) expected['migrate:rollback'] = 'quora migrate:rollback';

  for (const [name, command] of Object.entries(expected)) {
    if (manifest.scripts?.[name] !== command) {
      throw new Error(
        `Starter ${starter} memiliki script ${name} yang tidak standalone: ${String(manifest.scripts?.[name])}; seharusnya ${command}.`,
      );
    }
  }
}

async function compareTemplate(starter, packedTemplate) {
  let checkedFiles = 0;

  async function compareDirectory(source, packed, relativePath = '') {
    const entries = await readdir(source, { withFileTypes: true });
    for (const entry of entries) {
      if (ignoredEntries.has(entry.name)) continue;
      const sourcePath = join(source, entry.name);
      const packedPath = join(packed, entry.name);
      const filePath = relativePath ? join(relativePath, entry.name) : entry.name;

      if (entry.isDirectory()) {
        await compareDirectory(sourcePath, packedPath, filePath);
        continue;
      }
      if (!entry.isFile() || filePath === 'package.json') continue;

      let packedContent;
      try {
        packedContent = await readFile(packedPath);
      } catch {
        throw new Error(`Arsip packed ${starter} kehilangan file template: ${filePath}`);
      }
      const sourceContent = await readFile(sourcePath);
      if (!sourceContent.equals(packedContent)) {
        throw new Error(`Isi template packed ${starter} berbeda dari source: ${filePath}`);
      }
      checkedFiles++;
    }
  }

  await compareDirectory(join(root, 'starters', starter), packedTemplate);
  if (checkedFiles === 0) throw new Error(`Tidak ada file yang diverifikasi untuk ${starter}.`);
  return checkedFiles;
}

try {
  await mkdir(tarballDir, { recursive: true });
  await mkdir(extractDir, { recursive: true });

  for (const { generator, starter } of dedicatedStarters) {
    const packageDirectory = join(root, 'packages', generator);
    const before = new Set((await readdir(tarballDir)).filter((file) => file.endsWith('.tgz')));
    await run('pnpm', ['pack', '--pack-destination', tarballDir], packageDirectory);
    const created = (await readdir(tarballDir)).filter((file) => file.endsWith('.tgz') && !before.has(file));
    if (created.length !== 1) {
      throw new Error(`Paket ${generator} menghasilkan ${created.length} arsip, seharusnya tepat satu.`);
    }

    const packageExtract = join(extractDir, generator);
    await mkdir(packageExtract, { recursive: true });
    await run('tar', ['-xzf', join(tarballDir, created[0]), '-C', packageExtract], root);
    const packedTemplate = join(packageExtract, 'package', 'template');
    await validateStandaloneScripts(starter, packedTemplate);
    const checkedFiles = await compareTemplate(starter, packedTemplate);
    console.log(`✔ ${generator} → ${starter}: ${checkedFiles} file template cocok dengan arsip packed.`);
  }

  console.log(`\n✔ Parity template arsip terverifikasi untuk ${dedicatedStarters.length} generator starter khusus.`);
} finally {
  await rm(temp, { recursive: true, force: true });
}
