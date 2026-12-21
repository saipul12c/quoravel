/**
 * Server-only entry point: `@quoravel/bridge/server`.
 * Kept separate from the root entry so client bundles never pull in
 * `@quoravel/http` or Node built-ins.
 */
export { createRpcHandler } from './server.js';
export type { RpcServerOptions } from './server.js';
