import { describe, expect, it } from 'vitest';
import { AuthorizationError, createAuthorization } from './index.js';

interface TestUser {
  id: number;
  roles: string[];
}

const editor: TestUser = { id: 1, roles: ['editor'] };
const admin: TestUser = { id: 2, roles: ['admin'] };

const authz = createAuthorization<TestUser>()
  .defineRole('editor', ['post.update'])
  .defineRole('admin', ['*'])
  .definePolicy('post', {
    before: (user) => (user.roles.includes('admin') ? true : undefined),
    update: (user, post) => user.roles.includes('editor') && Boolean(post),
  });

describe('AuthorizationManager', () => {
  it('menjalankan policy sebelum permission', async () => {
    await expect(authz.allows(editor, 'post.update', { id: 1 })).resolves.toBe(true);
    // Handler menolak tanpa resource, lalu tidak ada permission yang menyelamatkan.
    await expect(authz.allows(editor, 'post.update')).resolves.toBe(false);
    await expect(authz.allows(editor, 'post.delete')).resolves.toBe(false);
  });

  it('memberi admin akses lewat before dan wildcard', async () => {
    await expect(authz.allows(admin, 'post.delete')).resolves.toBe(true);
    await expect(authz.allows(admin, 'anything.at.all')).resolves.toBe(true);
  });

  it('menolak pengguna anonim', async () => {
    await expect(authz.allows(null, 'post.update')).resolves.toBe(false);
  });

  it('authorize melempar AuthorizationError saat ditolak', async () => {
    await expect(authz.authorize(editor, 'post.delete')).rejects.toBeInstanceOf(AuthorizationError);
  });

  it('membatasi lewat view forUser', async () => {
    const view = authz.forUser(editor);
    await expect(view.can('post.update', { id: 9 })).resolves.toBe(true);
    await expect(view.cannot('post.delete')).resolves.toBe(true);
    expect(view.hasPermission('post.update')).toBe(true);
  });
});
