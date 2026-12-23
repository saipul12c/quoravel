# Panduan Rilis Beta

Dokumen ini menjelaskan cara merilis `0.1.0-beta.N` ke npm (ARCHITECTURE §5).

## Prasyarat sekali saja

1. Akun npmjs.com dengan **2FA aktif** dan akses ke organisasi `quoravel`.
2. Token granular npm (publish ke scope `@quoravel` + `create-quoravel`) disimpan sebagai secret `NPM_TOKEN`.
3. GitHub Environment `npm-publish` dengan protection rule.
4. Scope `@quoravel` dan nama `create-quoravel` sudah diverifikasi di registry.

## Langkah rilis

```bash
# 1. Pastikan bersih
pnpm install
pnpm lint && pnpm typecheck && pnpm test && pnpm test:coverage && pnpm build
pnpm --filter default-app build
pnpm exec playwright install --with-deps chromium firefox
pnpm test:e2e
pnpm test:release-smoke # pack, install, build, migrate, boot fresh scaffold

# 2. Catat perubahan (Changesets, lockstep)
pnpm changeset          # pilih paket, tipe bump, tulis ringkasan
pnpm version-packages   # naikkan versi + CHANGELOG

# 3. Verifikasi isi paket
pnpm -r exec npm pack --dry-run

# 4. Commit + tag
git add -A
git commit -m "chore(release): v0.1.0-beta.N"
git tag v0.1.0-beta.N
git push origin main --tags
```

CI juga menjalankan `pnpm test:release-smoke`: semua paket dipaketkan sebagai tarball, `create-quoravel` dipasang dari tarball lokal, lalu proyek hasil scaffold memasang tarball paket lokal, membangun server, menjalankan migrasi SQLite, dan diverifikasi melalui HTTP health check serta SSR. Tes ini tidak memakai kredensial npm dan tidak melakukan publikasi.

Workflow `publish-beta.yml` berjalan pada tag `v0.1.0-beta.*` dan mengulang seluruh gerbang rilis: lint → typecheck → unit test → coverage minimum 75% → build workspace → build starter + anggaran UI → E2E/axe → `npm publish --access public --tag beta --provenance` dengan urutan dependensi:

1. `@quoravel/contracts`
2. `@quoravel/core`, `@quoravel/ui`
3. `@quoravel/http`
4. `@quoravel/orm`, `@quoravel/security`
5. `@quoravel/bridge`
6. `@quoravel/cli`
7. `create-quoravel`

## Verifikasi pasca-rilis

```bash
npm view @quoravel/core dist-tags     # beta -> 0.1.0-beta.N
npx create-quoravel@beta uji-bersih
cd uji-bersih && npm install && npx quora migrate && npx quora dev
```

Instalasi bersih harus menyala dev server dalam < 3 menit.

## Dist-tag

- `beta` → rilis pra-stabil `0.1.0-beta.N`.
- `latest` → hanya untuk rilis stabil (`1.0.0`).

Jangan pernah menandai rilis beta sebagai `latest`.
