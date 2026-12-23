# @quoravel/tenancy

Infrastruktur isolasi tenant untuk Quoravel: registri tenant berdasarkan id atau domain, konteks permintaan, dan penyimpanan key-value yang selalu dibatasi ke satu tenant.

## Instalasi

```bash
npm install @quoravel/tenancy@beta
```

## Contoh

```ts
import { TenantRegistry, TenantScopedStore } from '@quoravel/tenancy';

const tenants = new TenantRegistry();
tenants.register({ id: 'acme', name: 'Acme', domain: 'acme.example.com', isolation: 'schema' });
tenants.register({ id: 'globex', name: 'Globex', isolation: 'shared', active: false });

const tenant = tenants.resolve('acme.example.com');
const context = tenants.contextFor(tenant.id, 'req_123');

const settings = new TenantScopedStore<{ theme: string }>('acme');
settings.set('ui', { theme: 'dark' });
settings.get('ui'); // { theme: 'dark' }
settings.entries(); // [['ui', { theme: 'dark' }]]
```

- `register()` menolak id atau domain yang sudah dipakai.
- `resolve()` menerima id maupun domain; `contextFor()` menolak tenant nonaktif.
- `TenantScopedStore` memberi prefiks tenant pada setiap kunci sehingga data tidak saling bocor.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
