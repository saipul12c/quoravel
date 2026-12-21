/**
 * @quoravel/contracts
 *
 * Leaf package: only interfaces, types and constant tokens live here.
 * It must never import another `@quoravel/*` package.
 */

// ---------------------------------------------------------------------------
// Generic helpers
// ---------------------------------------------------------------------------

export type MaybePromise<T> = T | Promise<T>;

export type Constructor<T = unknown> = new (...args: any[]) => T;

export type AbstractConstructor<T = unknown> = abstract new (...args: any[]) => T;

/** A token is any key usable to register/resolve a service. */
export type Token<T = unknown> = string | symbol | Constructor<T> | AbstractConstructor<T>;

export type Factory<T> = (container: ContainerContract) => T;

// ---------------------------------------------------------------------------
// Service container
// ---------------------------------------------------------------------------

export type BindingScope = 'transient' | 'singleton' | 'scoped';

export interface ContainerContract {
  bind<T>(token: Token<T>, factory: Factory<T>): this;
  singleton<T>(token: Token<T>, factory: Factory<T>): this;
  scoped<T>(token: Token<T>, factory: Factory<T>): this;
  instance<T>(token: Token<T>, value: T): this;
  resolve<T>(token: Token<T>): T;
  has(token: Token): boolean;
  createScope(): ContainerContract;
  /** Releases request-scoped resources (optional for custom containers). */
  dispose?(): MaybePromise<void>;
}

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

export interface ConfigContract {
  get<T = unknown>(key: string, fallback?: T): T;
  set(key: string, value: unknown): void;
  has(key: string): boolean;
  all(): Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// Service providers
// ---------------------------------------------------------------------------

export interface ServiceProviderContract {
  register(): void;
  boot?(): void;
}

// ---------------------------------------------------------------------------
// Logging
// ---------------------------------------------------------------------------

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface LoggerContract {
  debug(message: string, context?: Record<string, unknown>): void;
  info(message: string, context?: Record<string, unknown>): void;
  warn(message: string, context?: Record<string, unknown>): void;
  error(message: string, context?: Record<string, unknown>): void;
  child(bindings: Record<string, unknown>): LoggerContract;
}

// ---------------------------------------------------------------------------
// HTTP
// ---------------------------------------------------------------------------

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'OPTIONS' | 'HEAD';

export interface RouteMatch {
  params: Record<string, string>;
  name?: string;
}

export interface SessionContract {
  readonly id: string;
  get<T = unknown>(key: string, fallback?: T): T | undefined;
  set(key: string, value: unknown): void;
  has(key: string): boolean;
  forget(key: string): void;
  all(): Record<string, unknown>;
  regenerate(): void;
  destroy(): void;
  flashed<T = unknown>(key: string): T | undefined;
  /** One-request value, available on the next request. */
  flash(key: string, value: unknown): void;
}

export interface HttpContextContract {
  readonly request: Request;
  readonly params: Record<string, string>;
  readonly query: Record<string, string>;
  readonly container: ContainerContract;
  readonly requestId: string;
  readonly state: Map<string, unknown>;
  session: SessionContract | null;
  param(name: string): string | undefined;
  input<T = Record<string, unknown>>(): Promise<T>;
  /** One-request value (available after the next redirect). */
  flash(key: string, value: unknown): void;
  json(data: unknown, init?: ResponseInit): Response;
  html(markup: string, init?: ResponseInit): Response;
  text(body: string, init?: ResponseInit): Response;
  redirect(location: string, status?: number): Response;
  noContent(status?: number): Response;
}

export type RouteHandler = (ctx: HttpContextContract) => MaybePromise<Response>;

export type Middleware = (ctx: HttpContextContract, next: () => Promise<Response>) => Promise<Response>;

// ---------------------------------------------------------------------------
// Sessions
// ---------------------------------------------------------------------------

export interface SessionData {
  values: Record<string, unknown>;
  createdAt: number;
  lastActivity: number;
}

export interface SessionStoreContract {
  read(id: string): MaybePromise<SessionData | null>;
  write(id: string, data: SessionData, expiresAt: number): MaybePromise<void>;
  destroy(id: string): MaybePromise<void>;
}

// ---------------------------------------------------------------------------
// Authentication
// ---------------------------------------------------------------------------

export interface Authenticatable {
  getAuthId(): string | number;
}

export interface AuthGuardContract<TUser = unknown> {
  check(): boolean;
  guest(): boolean;
  user(): TUser | null;
  login(user: TUser): MaybePromise<void>;
  logout(): MaybePromise<void>;
}

// ---------------------------------------------------------------------------
// Database
// ---------------------------------------------------------------------------

export type SqlDialect = 'sqlite' | 'postgres';

export interface SqlDriverContract {
  readonly dialect: SqlDialect;
  /** Runs a statement returning rows. */
  query<T = Record<string, unknown>>(sql: string, params?: readonly unknown[]): Promise<T[]>;
  /** Runs a statement returning the affected row count. */
  execute(sql: string, params?: readonly unknown[]): Promise<number>;
  transaction<T>(fn: (driver: SqlDriverContract) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'CSRF_TOKEN_MISMATCH'
  | 'NOT_FOUND'
  | 'METHOD_NOT_ALLOWED'
  | 'RATE_LIMITED'
  | 'INTERNAL_ERROR';

export interface ErrorPayload {
  code: ErrorCode | (string & {});
  message: string;
  fields?: Record<string, string[]>;
  requestId?: string;
}

export interface ErrorEnvelope {
  error: ErrorPayload;
}

// ---------------------------------------------------------------------------
// Environment
// ---------------------------------------------------------------------------

export type AppEnv = 'development' | 'test' | 'production';

export interface AppEnvironment {
  APP_ENV?: AppEnv;
  APP_KEY?: string;
  APP_PREVIOUS_KEYS?: string;
  APP_URL?: string;
  PORT?: string;
  DB_CONNECTION?: SqlDialect;
  DB_URL?: string;
  SESSION_DRIVER?: 'memory' | 'database';
  TRUSTED_PROXIES?: string;
  LOG_LEVEL?: LogLevel;
  [key: string]: string | undefined;
}

// ---------------------------------------------------------------------------
// Well-known tokens
// ---------------------------------------------------------------------------

export const TOKEN = {
  Application: Symbol.for('quoravel.application'),
  Container: Symbol.for('quoravel.container'),
  Config: Symbol.for('quoravel.config'),
  Logger: Symbol.for('quoravel.logger'),
  Router: Symbol.for('quoravel.router'),
  Database: Symbol.for('quoravel.database'),
  Session: Symbol.for('quoravel.session'),
  Auth: Symbol.for('quoravel.auth'),
} as const;
