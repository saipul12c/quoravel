# Kontribusi

Terima kasih telah berkontribusi ke Quoravel.

## Alur

1. Fork & buat branch fitur (`feat/...`, `fix/...`).
2. Jalankan `pnpm install` (Node >= 20, pnpm 9).
3. Tulis kode + unit test. Setiap PR wajib menyertakan test dan entri `CHANGELOG.md`/changeset.
4. Jalankan `pnpm lint && pnpm typecheck && pnpm test`.
5. Buka PR terfokus (satu PR satu perubahan) dan tunggu review maintainer.

## Konvensi

- **Conventional Commits** (`feat:`, `fix:`, `docs:`, `test:`, `chore:`).
- TypeScript strict, ESM, tanpa output CommonJS pada `0.1.x`.
- Nilai dinamis SQL wajib melewati parameter binding.
- `@quoravel/ui` harus isomorphic: dilarang mengimpor `node:*`.
- `@quoravel/contracts` adalah leaf package: dilarang mengimpor paket `@quoravel/*` lain.

## Pelaporan Bug

Gunakan template issue di GitHub dan sertakan langkah reproduksi, versi Node, dan sistem operasi.
