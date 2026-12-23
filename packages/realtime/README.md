# @quoravel/realtime

Fondasi fitur realtime Quoravel: channel bernama, presence, dan kontrak adapter WebSocket tanpa membundel library WebSocket.

## Instalasi

```bash
npm install @quoravel/realtime@beta
```

## Contoh

```ts
import { attachSocket, Channel, createRealtime, PresenceChannel } from '@quoravel/realtime';

const hub = createRealtime().setChannelFactory((name) =>
  name.startsWith('presence:') ? new PresenceChannel(name) : new Channel(name),
);

hub.subscribe('chat:umum', (message) => console.log(message.event, message.data));
hub.publish('chat:umum', 'pesan.baru', { text: 'Halo' });

// Server WebSocket (mis. `ws`): hub <-> socket
attachSocket(hub, socket, { channel: 'chat:umum' });
```

Adapter transport cukup menyediakan `send()` dan `onmessage`, sehingga dapat dipakai di Node, browser, maupun runtime lain.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
