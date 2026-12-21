# @quoravel/bridge

Server Action tipe-aman (RPC) dengan skema validasi bersama klien/server, manifest ber-hash, dan client otomatis.

## Instalasi

```bash
npm install @quoravel/bridge@beta
```

## Contoh

```ts
import { defineAction, createActionManifest, createRpcHandler, v } from '@quoravel/bridge';

export const renameTodo = defineAction({
  name: 'renameTodo',
  file: 'app/Actions/todo.ts',
  input: v.object({ id: v.number({ int: true }), title: v.string({ min: 1 }) }),
  handler: async ({ id, title }) => ({ id, title }),
});

const manifest = createActionManifest([renameTodo]);
const handler = createRpcHandler({ manifest }); // POST /_quoravel/rpc/<hash>
```

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
