# Changelog

## Unreleased

- Menambahkan batching terbatas, deduplikasi input, dan cache in-memory TTL/LRU.
- Menambahkan kontrak cache eksternal dan identitas cache berdasarkan provider/model version.
- Menambahkan AbortSignal untuk pembatalan request embedding.
- Memvalidasi jumlah vektor, dimensi, dan nilai finite dari provider.
- Memperluas regression tests untuk batching, cache, cancellation, dan respons provider invalid.

## 0.2.0-beta.3

- Rilis awal `@quoravel/embeddings`: antarmuka provider embedding, registry layanan, serta helper kemiripan kosinus, normalisasi, dan tetangga terdekat.
- Status: disiapkan di repository; belum dipublikasikan ke npm.
