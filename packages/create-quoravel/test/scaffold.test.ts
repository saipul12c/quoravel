import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { scaffold } from '../lib/scaffold.js';

const originalCwd = process.cwd();
const temporaryDirectories: string[] = [];

afterEach(async () => {
  process.chdir(originalCwd);
  await Promise.all(temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

async function generate(starterName: string, includeNodeTypes = false) {
  const root = await mkdtemp(join(tmpdir(), 'quoravel-preset-'));
  temporaryDirectories.push(root);
  const packageRoot = join(root, 'creator');
  const template = join(packageRoot, 'template');
  await mkdir(template, { recursive: true });
  await writeFile(join(packageRoot, 'package.json'), JSON.stringify({ name: 'create-quoravel-test', version: '0.2.0-beta.3' }));
  await writeFile(join(template, 'package.json'), JSON.stringify({ name: 'starter-template', version: '0.2.0-beta.3' }));
  await writeFile(join(template, 'README.md'), '# Generated app\\n');
  if (includeNodeTypes) {
    await writeFile(join(template, 'tsconfig.json'), JSON.stringify({ compilerOptions: { types: ['node'] } }));
  }
  await writeFile(join(template, '.env.example'), 'APP_KEY=\\n');
  process.chdir(root);

  const target = await scaffold({
    packageRoot,
    starterName,
    args: ['generated-app'],
    preset: { slug: 'sample', title: 'Sample', features: ['Feature A'] },
    usage: 'create-quoravel-test <app>',
  });
  const metadata = JSON.parse(await readFile(join(target, 'quoravel.preset.json'), 'utf8')) as Record<string, unknown>;
  const readme = await readFile(join(target, 'README.md'), 'utf8');
  const packageManifest = JSON.parse(await readFile(join(target, 'package.json'), 'utf8')) as { devDependencies?: Record<string, string> };
  return { metadata, readme, packageManifest };
}

describe('generator preset implementation status', () => {
  it('labels generic default-app presets as metadata-only', async () => {
    const result = await generate('default-app');
    expect(result.metadata.implementationStatus).toBe('preset-metadata-only');
    expect(result.readme).toContain('blueprint metadata saja');
    expect(result.readme).toContain('belum dibuat otomatis');
  });

  it('labels a domain starter as starter-backed', async () => {
    const result = await generate('blog-app');
    expect(result.metadata.implementationStatus).toBe('starter-backed');
    expect(result.readme).toContain('starter domain Quoravel');
  });

  it('adds Node ambient type definitions to standalone TypeScript projects', async () => {
    const result = await generate('blog-app', true);
    expect(result.packageManifest.devDependencies?.['@types/node']).toBe('^22.10.2');
  });

  it('does not add Node type definitions when a template does not request them', async () => {
    const result = await generate('blog-app');
    expect(result.packageManifest.devDependencies?.['@types/node']).toBeUndefined();
  });
});
