# Panduan Migrasi

## 1. Migrasi database

Quoravel memakai berkas migrasi berversi dengan pasangan `up`/`down` di `database/migrations/`.

```ts
import type { MigrationContext } from '@quoravel/orm';

export async function up({ connection }: MigrationContext): Promise<void> {
  await connection.statement(
    'create table if not exists "posts" ("id" integer primary key autoincrement, "title" text not null)',
  );
}

export async function down({ connection }: MigrationContext): Promise<void> {
  await connection.statement('drop table if exists "posts"');
}
```

```bash
npx quora migrate           # jalankan semua migrasi baru (satu batch)
npx quora migrate:rollback  # batalkan batch terakhir
```

Catatan:
- Riwayat migrasi disimpan di tabel `_quoravel_migrations`.
- PostgreSQL memakai advisory lock sehingga dua proses tidak bermigrasi bersamaan.
- Selalu tulis `down` yang benar-benar membalik `up`.
- Untuk PostgreSQL, gunakan `serial primary key`; SQLite memakai `integer primary key autoincrement`.

## 2. Upgrade antar versi Quoravel

Seluruh paket `@quoravel/*` mengikuti versi **lockstep**. Upgrade semuanya sekaligus:

```bash
npm install @quoravel/core@beta @quoravel/http@beta @quoravel/ui@beta \
  @quoravel/bridge@beta @quoravel/orm@beta @quoravel/security@beta \
  @quoravel/cli@beta @quoravel/contracts@beta
```

Kebijakan:
- Selama `0.x`, *breaking changes* diizinkan dan dinaikkan minimal minor.
- Setiap perubahan API publik dicatat di `CHANGELOG.md` paket terkait.
- Jalankan ulang `npm run build` setelah upgrade; konfigurasi dibekukan saat build.

## 3. Upgrade versi beta

Baseline source repository adalah `0.2.0-beta.3` (disiapkan, belum dipublikasikan); versi npm yang sudah terbit adalah `0.2.0-beta.2`. `0.1.0-beta.1` adalah beta awal. Seluruh versi tetap pre-release, bukan stable. Seluruh paket Quoravel harus di-upgrade bersama karena menggunakan versi lockstep.



1. Baca `CHANGELOG.md` root dan setiap paket.
2. Jalankan `npx quora migrate` untuk migrasi baru.
3. Jalankan `pnpm test`/`npm test` pada aplikasi Anda.
4. Sapu API yang ditandai deprecated; biasanya ada pengganti langsung. Jangan mengasumsikan kompatibilitas antar-beta; periksa changelog dan uji aplikasi sebelum deploy.
