# @quoravel/compliance

Utilitas kepatuhan untuk Quoravel: klasifikasi data, aturan retensi, redaksi PII, dan pencatatan persetujuan subjek data.

## Instalasi

```bash
npm install @quoravel/compliance@beta
```

## Contoh

```ts
import { ConsentLedger, highestClassification, isExpired, redact } from '@quoravel/compliance';

const consents = new ConsentLedger();
consents.grant('user_42', 'marketing');
consents.has('user_42', 'marketing'); // true
consents.revoke('user_42', 'marketing');
consents.has('user_42', 'marketing'); // false

highestClassification(['public', 'confidential']); // 'confidential'

const rule = { classification: 'internal' as const, retainDays: 90 };
isExpired('2025-01-01T00:00:00.000Z', rule); // true bila sudah lewat 90 hari

redact('Hubungi budi@example.com atau 0812-3456-7890');
// 'Hubungi [redacted:email] atau [redacted:phone]'
```

- `highestClassification()` mengambil tingkat klasifikasi paling sensitif.
- `isExpired()` membandingkan umur data dengan aturan retensi.
- `redact()` menyamarkan email, nomor kartu, dan telepon.
- `ConsentLedger` menyimpan riwayat grant/revoke terbaru per subjek dan tujuan.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
