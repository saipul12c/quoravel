#!/usr/bin/env node
import { createHash, randomBytes } from 'node:crypto';
import { join } from 'node:path';

import { loadEnvironment } from '@quoravel/core';
import { Connection } from '@quoravel/orm';

loadEnvironment(process.cwd());

function option(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

const name = option('--name')?.trim();
const userIdValue = option('--user-id');
const userId = Number(userIdValue);
const expiresInDaysValue = option('--expires-in-days');
const expiresInDays = expiresInDaysValue === undefined ? 90 : Number(expiresInDaysValue);

if (!name || name.length > 100 || !Number.isSafeInteger(userId) || userId <= 0 || !Number.isSafeInteger(expiresInDays) || expiresInDays < 1 || expiresInDays > 3650) {
  console.error('Penggunaan: npm run token:create -- --name <nama-token> --user-id <id-subjek> [--expires-in-days 1..3650] (default: 90)');
  process.exit(1);
}

const config = (process.env.DB_CONNECTION ?? 'sqlite') === 'postgres'
  ? {
      driver: 'postgres',
      url: process.env.DB_URL ?? 'postgres://quoravel:quoravel@localhost:5432/quoravel',
    }
  : {
      driver: 'sqlite',
      database: process.env.DB_DATABASE ?? join(process.cwd(), 'database', 'database.sqlite'),
    };

const token = 'qrv_' + randomBytes(32).toString('base64url');
const tokenHash = createHash('sha256').update(token, 'utf8').digest('hex');
const expiresAt = new Date(Date.now() + expiresInDays * 24 * 60 * 60 * 1000).toISOString();
const connection = await Connection.open(config);

try {
  await connection.table('api_tokens').insert({
    name,
    token_hash: tokenHash,
    user_id: userId,
    expires_at: expiresAt,
    created_at: new Date().toISOString(),
  });
  console.log('Token berhasil dibuat. Salin sekarang; token mentah tidak disimpan dan tidak dapat ditampilkan kembali.');
  console.log('TOKEN=' + token);
} finally {
  await connection.close();
}
