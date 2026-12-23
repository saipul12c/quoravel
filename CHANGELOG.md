# Changelog

## 0.2.0-beta.3 — Perbaikan rilis dan hardening scaffold (disiapkan)

- Memperbaiki manifest paket npm agar dependency internal workspace dikonversi ke versi registry saat prepack.
- Memperbaiki scaffold create-quoravel dan quora new beserta penyelarasan versi dependency.
- Menambahkan smoke test kedua binary CLI dari tarball, instalasi, build, migrasi, health endpoint, dan SSR.
- Memperketat validasi lokasi scaffold terhadap path traversal dan symlink escape.
- Memperbaiki kepercayaan rantai proxy untuk resolusi IP klien dan validasi CIDR.
- Status: disiapkan di repository; belum dipublikasikan ke npm.

## 0.2.0-beta.2 — Validasi Trusted Publishing OIDC

- Seluruh sembilan paket berhasil dipublikasikan ke npm melalui GitHub Actions Trusted Publishing OIDC.
- Provenance ditandatangani dan dipublikasikan; versi dan dist-tag beta diverifikasi pada seluruh paket.
- Ditemukan known issue instalasi scaffold akibat dependency workspace:*; perbaikan disiapkan pada beta.3.
- Status: sudah dipublikasikan ke npm, dengan known issue scaffold.

## 0.2.0-beta.1 — Beta sebelumnya

- Rilis beta sebelumnya untuk seluruh sembilan paket Quoravel. Sudah dipublikasikan ke npm.

## 0.1.0-beta.1 — Beta pertama

- Rilis beta pertama: contracts, core, http, ui, bridge, orm, security, cli, dan create-quoravel.

Seluruh paket publik menggunakan versi lockstep. Versi repository bukan bukti bahwa versi sudah tersedia di npm; status publikasi harus diverifikasi terpisah.
