# Kebijakan Keamanan

## Versi yang Didukung

Rilis `0.1.x-beta` menerima perbaikan keamanan selama siklus beta.

## Melaporkan Kerentanan

**Jangan** membuka issue publik untuk kerentanan keamanan. Gunakan
[Private Vulnerability Reporting](https://github.com/saipul12c/quoravel/security/advisories/new)
atau email maintainer melalui profil GitHub `saipul12c`.

Sertakan: deskripsi, langkah reproduksi, dampak, dan versi yang terdampak.
Kami berupaya merespons dalam 72 jam dan menyelaraskan jadwal perbaikan
sebelum pengumuman publik.

## Prinsip Keamanan Beta

- CSRF aktif secara bawaan pada seluruh rute mutasi.
- Escaping otomatis teks/atribut UI; HTML mentah hanya opt-in.
- Seluruh nilai dinamis ORM melewati parameter binding.
- Rahasia (`APP_KEY`, kredensial) hanya dari environment dan diredaksi di log.
