import { ServiceProvider } from '@quoravel/core';
import { TOKEN } from '@quoravel/contracts';
import type { Connection } from '@quoravel/orm';
import { PostRepository } from '../Models/Post';

/** Registers application bindings (runs before all providers boot). */
export class AppServiceProvider extends ServiceProvider {
  override register(): void {
    this.app.scoped(
      PostRepository,
      (container) => new PostRepository(container.resolve<Connection>(TOKEN.Database)),
    );
  }
}
