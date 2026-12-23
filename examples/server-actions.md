# Server Actions dan validasi

Definisikan input dengan schema bersama agar payload divalidasi di sisi server.
Setiap action yang mengubah data harus memasang middleware autentikasi dan
otorisasi yang sesuai.

```ts
import { defineAction, v } from '@quoravel/bridge';

export const updateProfile = defineAction({
  name: 'profile.update',
  input: v.object({ displayName: v.string({ min: 2, max: 80, trim: true }) }),
  middleware: [requireAuthenticatedUser],
  handler: async ({ input }) => ({ displayName: input.displayName }),
});
```

`requireAuthenticatedUser` adalah middleware aplikasi yang harus didefinisikan
sendiri sesuai mekanisme autentikasi aplikasi.
