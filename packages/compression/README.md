# @quoravel/compression

Negosiasi `Accept-Encoding` dan kompresi response HTTP untuk Quoravel. Hanya memakai Web API (`Request`, `Response`, `Headers`) dan menerima fungsi encoder dari luar, sehingga tetap isomorphic di Node, browser, maupun edge runtime.

## Instalasi

```bash
npm install @quoravel/compression@beta
```

## Contoh

```ts
import { compressResponse, isCompressible, negotiateEncoding } from '@quoravel/compression';

const request = new Request('https://example.com', {
  headers: { 'accept-encoding': 'gzip, br;q=0.9' },
});

const response = new Response(JSON.stringify({ ok: true }), {
  headers: { 'content-type': 'application/json' },
});

negotiateEncoding(request.headers.get('accept-encoding')); // "gzip"
isCompressible('application/json', 4096); // true

const compressed = await compressResponse(request, response, { threshold: 512 }, async (body, encoding) => {
  // Hubungkan encoder pilihan Anda (CompressionStream, brotli, zlib, ...).
  console.log(`mengompres ${body.byteLength} byte dengan ${encoding}`);
  return body;
});
```

- `parseAcceptEncoding` membaca q-value dan mengurutkan preferensi klien.
- `negotiateEncoding` memilih encoding terbaik yang didukung dan tidak dikecualikan.
- `isCompressible` menyaring berdasarkan `content-type` dan ukuran minimum.
- `compressResponse` menambahkan `Vary: accept-encoding` dan `Content-Encoding` saat berhasil.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
