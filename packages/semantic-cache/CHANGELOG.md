# Changelog

## 0.2.0-beta.3

- Rilis awal `@quoravel/semantic-cache`: cache berbasis kemiripan embedding dengan ambang skor, TTL, kapasitas, callback eviksi, dan statistik hit/miss.
- Status: disiapkan di repository; belum dipublikasikan ke npm.

## Unreleased

- Validasi batas kapasitas, TTL, query, embedding, dimensi vektor, dan skor similarity.
- Isolasi error callback eviksi agar observer tidak merusak operasi cache.
- Regression tests untuk TTL, kondisi batas, dan input embedding tidak valid.
