# Build dan deployment

1. Gunakan Node.js 20 atau lebih baru.
2. Instal dependency dengan lockfile yang dikomit.
3. Atur `APP_ENV=production`, `APP_KEY`, URL publik, dan konfigurasi database.
4. Pastikan Argon2 tersedia jika kebijakan password produksi mewajibkannya.
5. Jalankan migrasi satu kali sebagai deployment job.
6. Jalankan `quora build`, lalu start artefak server hasil build.
7. Pastikan health endpoint dan graceful shutdown bekerja di platform hosting.

Jangan commit file `.env`, kredensial database, token npm, atau kunci enkripsi.
