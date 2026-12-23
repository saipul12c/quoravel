import { createHash } from 'node:crypto';
import type { MigrationContext } from '@quoravel/orm';

/**
 * Re-key existing database sessions using SHA-256. The browser keeps the
 * original random bearer ID; only its digest is stored in the database.
 */
export async function up({ connection }: MigrationContext): Promise<void> {
  const rows = await connection.table<{ id: string }>('sessions').select('id').get();

  for (const row of rows) {
    // Makes the migration safe if the application was already writing digests.
    if (/^[a-f0-9]{64}$/.test(row.id)) continue;

    const digest = createHash('sha256').update(row.id, 'utf8').digest('hex');
    await connection.table('sessions').where('id', row.id).update({ id: digest });
  }
}

/** The original bearer IDs cannot be recovered from one-way digests. */
export async function down(): Promise<void> {
  throw new Error(
    '0004_hash_session_ids tidak dapat di-rollback: ID session asli tidak disimpan. Jangan downgrade @quoravel/security ke versi sebelum hashing session.',
  );
}
