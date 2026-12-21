import { loadEnvironment } from '@quoravel/core';

/**
 * Dimuat sebagai import pertama di `server.ts` agar isi `.env` sudah masuk ke
 * `process.env` sebelum modul konfigurasi (yang membaca env saat import)
 * dievaluasi. Process env yang sudah ada tetap menang.
 */
loadEnvironment(process.cwd());
