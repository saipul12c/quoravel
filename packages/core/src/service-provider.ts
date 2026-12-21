import type { Application } from './application.js';
import type { ServiceProviderContract } from '@quoravel/contracts';

/** Base class for application service providers. */
export abstract class ServiceProvider implements ServiceProviderContract {
  constructor(protected readonly app: Application) {}

  abstract register(): void;

  boot(): void {
    // optional
  }
}
