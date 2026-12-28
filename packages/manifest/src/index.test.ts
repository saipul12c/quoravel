import { describe, expect, it } from 'vitest';
import {
  parseManifest,
  planUninstall,
  resolveComposition,
  satisfiesVersion,
  validateManifest,
  type ApplicationManifest,
} from './index.js';

const manifest = (id: string, version = '1.2.0', extra: Partial<ApplicationManifest> = {}): ApplicationManifest => ({
  id, name: id, version, ...extra,
});

describe('application manifest contracts', () => {
  it('validates legacy manifests and richer component contracts', () => {
    expect(validateManifest({ name: 'app', version: '1.0.0', providers: ['db'] }).valid).toBe(true);
    expect(validateManifest(manifest('web', '1.0.0', {
      kind: 'starter',
      requires: [{ id: 'auth', range: '^1.0.0' }],
      provides: ['http.routes'],
      files: [{ path: 'src/routes.ts', hash: 'sha256:abc' }],
    })).valid).toBe(true);
    expect(validateManifest(manifest('bad', '1.0.0', {
      requires: [{ id: 'x' }, { id: 'x' }],
      files: [{ path: '../outside', hash: 'x' }],
    })).valid).toBe(false);
    expect(parseManifest({ name: 'legacy', version: '1' }).name).toBe('legacy');
    expect(validateManifest(manifest('windows-path', '1.0.0', { files: [{ path: 'C:\\\\outside.ts', hash: 'x' }] })).valid).toBe(false);
  });

  it('validates capability identifiers and rejects duplicate or ambiguous names', () => {
    expect(validateManifest(manifest('provider', '1.0.0', { provides: ['storage.driver', 'cache-local', 'identity2'] })).valid).toBe(true);
    expect(validateManifest(manifest('bad-space', '1.0.0', { provides: ['storage driver'] })).valid).toBe(false);
    expect(validateManifest(manifest('bad-case', '1.0.0', { provides: ['Storage.Driver'] })).valid).toBe(false);
    expect(validateManifest(manifest('duplicate', '1.0.0', { provides: ['storage.driver', 'storage.driver'] })).valid).toBe(false);
    expect(validateManifest(manifest('bad-conflict', '1.0.0', { conflicts: [{ capability: 'Storage.Driver' }] })).valid).toBe(false);
  });

  it('supports deterministic semver range checks', () => {
    expect(satisfiesVersion('1.5.0', '^1.2.0')).toBe(true);
    expect(satisfiesVersion('2.0.0', '^1.2.0')).toBe(false);
    expect(satisfiesVersion('1.2.9', '~1.2.0')).toBe(true);
    expect(satisfiesVersion('1.3.0', '~1.2.0')).toBe(false);
    expect(satisfiesVersion('1.2.0', '>=1.0.0 <2.0.0')).toBe(true);
    expect(satisfiesVersion('20.12.0', '>=20')).toBe(true);
    expect(satisfiesVersion('20.12.0', '^20')).toBe(true);
    expect(satisfiesVersion('not-semver', '*')).toBe(false);
  });

  it('resolves transitive dependencies in a stable order and writes a stable lockfile', () => {
    const result = resolveComposition({
      roots: ['store'],
      catalog: [
        manifest('store', '1.0.0', { kind: 'starter', requires: [{ id: 'auth', range: '^1.0.0' }] }),
        manifest('auth', '1.4.0', { kind: 'module', requires: [{ id: 'crypto' }], provides: ['identity'] }),
        manifest('crypto', '2.0.0', { kind: 'package' }),
      ],
    });
    expect(result.valid).toBe(true);
    expect(result.order).toEqual(['crypto', 'auth', 'store']);
    expect(result.lockfile?.components.map((item) => item.id)).toEqual(['auth', 'crypto', 'store']);
    expect(resolveComposition({
      roots: ['store'],
      catalog: [
        manifest('crypto', '2.0.0', { kind: 'package' }),
        manifest('auth', '1.4.0', { kind: 'module', requires: [{ id: 'crypto' }], provides: ['identity'] }),
        manifest('store', '1.0.0', { kind: 'starter', requires: [{ id: 'auth', range: '^1.0.0' }] }),
      ],
    }).lockfile).toEqual(result.lockfile);
  });

  it('reports missing, incompatible, cyclic and conflicting components', () => {
    expect(resolveComposition({ roots: ['web'], catalog: [manifest('web', '1.0.0', { requires: [{ id: 'missing' }] })] }).valid).toBe(false);
    expect(resolveComposition({ roots: ['web'], catalog: [
      manifest('web', '1.0.0', { requires: [{ id: 'auth', range: '^2.0.0' }] }), manifest('auth', '1.2.0'),
    ] }).errors.join(' ')).toContain('tidak cocok');
    expect(resolveComposition({ roots: ['a'], catalog: [
      manifest('a', '1.0.0', { requires: [{ id: 'b' }] }), manifest('b', '1.0.0', { requires: [{ id: 'a' }] }),
    ] }).errors.join(' ')).toContain('Siklus');
    expect(resolveComposition({ roots: ['a', 'b'], catalog: [
      manifest('a', '1.0.0', { conflicts: [{ id: 'b' }] }), manifest('b'),
    ] }).errors.join(' ')).toContain('konflik');
  });

  it('checks runtime constraints and warns for missing optional dependencies', () => {
    const result = resolveComposition({
      roots: ['web'],
      runtime: { node: '18.0.0' },
      catalog: [manifest('web', '1.0.0', {
        engines: { node: '>=20.0.0' },
        requires: [{ id: 'telemetry', optional: true }],
      })],
    });
    expect(result.valid).toBe(false);
    expect(result.errors.join(' ')).toContain('runtime terdeteksi');
    expect(result.warnings.join(' ')).toContain('opsional');
  });
});

describe('safe uninstall planning', () => {
  it('removes only unchanged exclusively-owned files', () => {
    const plan = planUninstall('blog', ['blog', 'auth'], [
      { path: 'src/blog.ts', owners: ['blog'], generatedHash: 'a', currentHash: 'a' },
      { path: 'src/auth.ts', owners: ['blog', 'auth'], generatedHash: 'b', currentHash: 'b' },
      { path: 'src/custom.ts', owners: ['blog'], generatedHash: 'c', currentHash: 'user-edit' },
    ]);
    expect(plan.remove).toEqual(['src/blog.ts']);
    expect(plan.preserveShared).toEqual(['src/auth.ts']);
    expect(plan.preserveModified).toEqual(['src/custom.ts']);
    expect(plan.remainingComponents).toEqual(['auth']);
    expect(plan.safe).toBe(true);
  });

  it('never removes files with unknown ownership metadata', () => {
    const plan = planUninstall('blog', ['blog'], [
      { path: 'src/unknown.ts', owners: [], generatedHash: 'a', currentHash: 'a' },
    ]);
    expect(plan.remove).toEqual([]);
    expect(plan.unknownOwnership).toEqual(['src/unknown.ts']);
    expect(plan.safe).toBe(false);
  });
});
