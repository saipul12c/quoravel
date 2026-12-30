# crm-app — Quoravel CRM Starter

CRM full-stack dengan workspace multi-tenant, perusahaan, kontak, pipeline peluang, riwayat tahap, dan timeline aktivitas.

## Menjalankan
```bash
pnpm install
pnpm --filter crm-app migrate
pnpm --filter crm-app dev
```

Akun demo development: `owner@quoravel.dev` / `password`. Data demo hanya dibuat di luar production.

## Production provisioning
Atur `APP_ENV=production`, `APP_KEY`, `BOOTSTRAP_ADMIN_EMAIL`, dan `BOOTSTRAP_ADMIN_PASSWORD` (minimal 12 karakter) sebelum migrasi. `BOOTSTRAP_ADMIN_NAME` dan `BOOTSTRAP_TEAM_NAME` opsional. Migrasi membuat admin dan workspace awal; password disimpan sebagai hash.

## Fitur
- Workspace membership owner/admin/member dan route guard berbasis keanggotaan.
- Perusahaan dan kontak dengan validasi panjang/email; relasi lintas workspace ditolak.
- Deal pipeline: lead, qualified, proposal, won, lost; nominal integer dan mata uang IDR/USD.
- Perubahan tahap deal dicatat pada stage history dalam transaksi yang sama.
- Aktivitas call/meeting/email/note wajib terkait kontak atau deal dalam workspace yang sama.
- List view menampilkan maksimal 50 record per kategori. Pencarian/pagination lanjutan belum tersedia.

Email/calendar sync, telephony, enrichment, marketing automation, payment provider belum tersedia dan tidak diklaim.
