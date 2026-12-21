import { CsrfManager } from '@quoravel/security';

/** Shared CSRF manager: the middleware and page renderer use the same instance. */
export const csrf = new CsrfManager();
