import { ServiceProvider } from '@quoravel/core';
import { TOKEN } from '@quoravel/contracts';
import type { Connection } from '@quoravel/orm';
import { PasswordHasher } from '@quoravel/security';
import { hasher } from '../Support/hash';
import { TodoRepository } from '../Models/Todo';

/** Registers application bindings (runs before all providers boot). */
export class AppServiceProvider extends ServiceProvider {
  override register(): void {
    this.app.instance(PasswordHasher, hasher);
    this.app.scoped(
      TodoRepository,
      (container) => new TodoRepository(container.resolve<Connection>(TOKEN.Database)),
    );
  }
}
