# Kebijakan Keamanan

## Versi yang Didukung

Seluruh rilis Quoravel saat ini masih beta pada lini `0.x`, termasuk baseline `0.2.0-beta.3`. Perbaikan keamanan diterapkan pada lini beta yang didukung; belum ada rilis stable. Lihat [panduan rilis](docs/RELEASE.md) untuk kebijakan versi.

## Melaporkan Kerentanan

**Jangan** membuka issue publik untuk kerentanan keamanan. Gunakan
[Private Vulnerability Reporting](https://github.com/saipul12c/quoravel/security/advisories/new)
atau email maintainer melalui profil GitHub `saipul12c`.

Sertakan: deskripsi, langkah reproduksi, dampak, dan versi yang terdampak.
Kami berupaya merespons dalam 72 jam dan menyelaraskan jadwal perbaikan
sebelum pengumuman publik.

## Prinsip Keamanan Beta

- Starter memasang validasi CSRF pada seluruh rute mutasi.
- Akun demo hanya dibuat pada development/test; production tidak menerima kredensial demo bawaan.
- Dashboard dan aksi Todo pada starter memerlukan user yang terverifikasi dari database.
- Escaping otomatis teks/atribut UI; HTML mentah hanya opt-in.
- Seluruh nilai dinamis ORM melewati parameter binding.
- Rahasia (`APP_KEY`, kredensial) hanya dari environment dan diredaksi di log.
