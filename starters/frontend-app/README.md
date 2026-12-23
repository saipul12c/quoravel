# frontend-app (Starter Quoravel)

Starter khusus frontend: server tipis untuk SSR + penyajian aset, komponen `@quoravel/ui` berbasis signals, dan hydration island. Tanpa database, sesi, atau autentikasi.

## Menjalankan (di dalam monorepo)

```bash
pnpm install
pnpm build
pnpm --filter frontend-app dev
```

Buka http://localhost:3000.

## Struktur

```text
resources/
  ui/            # Komponen & halaman (signals)
  styles/        # CSS global
routes/web.ts    # Definisi rute
app/Support/     # Renderer halaman & resolver aset
server.ts        # Bootstrap HTTP + static files
client.ts        # Entry hydration island
quoravel.config.ts
```

## Skrip

| Skrip | Fungsi |
| :--- | :--- |
| `quora dev` | Dev server dengan reload. |
| `quora build` | Artefak produksi `dist/server` + `dist/client`. |
| `npm run start` | Jalankan hasil build (`node dist/server/server.js`). |
