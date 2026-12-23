# @quoravel/container

Helper *dependency injection* di atas IoC container `@quoravel/core`: token bertipe, metadata `injectable()`, binding kondisional, resolusi massal, dan proxy *lazy*.

## Instalasi

```bash
npm install @quoravel/container@beta
```

## Contoh

```ts
import { bindIf, createContainer, createToken, injectable } from '@quoravel/container';

const Clock = createToken<{ now(): Date }>('clock');

@injectable(Clock)
class Greeter {
  constructor(private readonly clock: { now(): Date }) {}
  greet() {
    return `Halo, sekarang ${this.clock.now().toISOString()}`;
  }
}

const container = createContainer();
bindIf(container, Clock, () => ({ now: () => new Date() }));
const greeter = container.resolve(Greeter);
```

`Container` tetap berasal dari `@quoravel/core`; paket ini tidak menduplikasi implementasinya.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
