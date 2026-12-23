# API Reference (ringkas) — Quoravel `0.2.0-beta.3`

> Referensi ini menjelaskan API source baseline `0.2.0-beta.3` (disiapkan, belum dipublikasikan). Versi npm terbaru yang sudah terbit adalah `0.2.0-beta.2`; beta awal `0.1.0-beta.1` adalah riwayat. Seluruh API masih beta dan dapat berubah.

Reference lengkap dihasilkan dari deklarasi TypeScript (`.d.ts`) setiap paket. Dokumen ini merangkum permukaan API publik utama.

## `@quoravel/contracts`

- Tipe: `ContainerContract`, `ConfigContract`, `LoggerContract`, `HttpContextContract`, `Middleware`, `RouteHandler`, `SessionContract`, `SessionStoreContract`, `AuthGuardContract`, `SqlDriverContract`, `ErrorEnvelope`, `ErrorCode`, `AppEnvironment`.
- Konstanta: `TOKEN` (`Application`, `Container`, `Config`, `Logger`, `Router`, `Database`, `Session`, `Auth`).

## `@quoravel/core`

| Ekspor | Keterangan |
| :--- | :--- |
| `Container` | IoC container: `bind`, `singleton`, `scoped`, `instance`, `resolve`, `createScope`, `onDispose`, `dispose`. |
| `Application` | Container + config + env + provider lifecycle (`registerProvider`, `boot`). |
| `ConfigRepository` | Akses dot-path `get`/`set`/`has`/`all`/`merge`. |
| `ServiceProvider` | Kelas dasar provider (`register`, `boot`). |
| `createLogger` | Logger terstruktur dengan redaksi rahasia. |
| `parseEnv`, `loadEnvironment` | Pemuat `.env` (process env menang). |
| `QuoravelError`, `HttpException`, `ValidationException`, `NotFoundError`, `UnauthorizedError`, `SecurityException` | Hierarki error. |
| `CircularDependencyError`, `BindingNotFoundError` | Error container. |

## `@quoravel/http`

| Ekspor | Keterangan |
| :--- | :--- |
| `Router` | `get/post/put/patch/delete/options/head`, `group({ prefix, middleware, name })`, `url(name, params)`, `match`. |
| `RadixRouter` | Pohon segmen: statis > `:param` > `*wildcard`. |
| `HttpKernel` | `handle(Request): Promise<Response>`, health check `/_quoravel/health`, hook `onRequest`/`onError`/`onTerminate`, disposal scoped container per request. |
| `HttpContext` | `request`, `params`, `query`, `session`, `input()`, `json/html/text/redirect/noContent`, `cookies`. |
| `compose` | Pipeline middleware model bawang (onion). |
| `installGracefulShutdown` | `ShutdownController` (`shutdown`, `dispose`); injectable signals/exit untuk test. |
| `errorToResponse` | Envelope error seragam (`ARCHITECTURE §7.2`). |
| `toWebRequest`, `sendWebResponse` | Konversi Node ⇄ Web standard. |
| `staticFiles` | Middleware penyaji aset statis dengan pemeriksaan path (realpath) dan cache produksi. |

## `@quoravel/ui`

| Ekspor | Keterangan |
| :--- | :--- |
| `signal`, `computed`, `effect`, `batch`, `untrack`, `peek` | Primitif reaktivitas fine-grained. |
| `onCleanup`, `runWithOwner`, `createOwner`, `disposeOwner` | Kepemilikan efek. |
| `h`, `fragment`, `raw` | Pembuat node. `raw()` adalah satu-satunya jalur HTML mentah. |
| `Show`, `For` | Kontrol alur deklaratif. |
| `defineComponent({ props, setup })` | Komponen dengan skema props dan lifecycle. |
| `onMount`, `onUnmount` | Hook lifecycle komponen. |
| `render`, `hydrate` | Renderer DOM dan hydration. |
| `renderToString`, `renderDocument`, `serializeState` | SSR + state aman (`__QUORAVEL_STATE__`). |
| `escapeText`, `escapeAttribute` | Escaping otomatis. |

## `@quoravel/bridge`

| Ekspor | Keterangan |
| :--- | :--- |
| `defineAction` | Mendefinisikan server action (`name`, `file`, `input`, `output`, `middleware`, `handler`). |
| `v` | Skema validasi bersama (`string`, `number`, `boolean`, `object`, `array`, `union`, `literal`, `enum`, `optional`, `nullable`, `default`, `any`). |
| `actionHash`, `createActionManifest`, `toClientManifest` | Identitas & registry action (SHA-256 16 hex). |
| `createRpcHandler` | Handler `POST /_quoravel/rpc/:hash` (subpath server-only `@quoravel/bridge/server`). |
| `createRpcClient` | Client bertipe dengan validasi klien + CSRF. |
| `ActionError` | Error terstruktur (`code`, `fields`, `requestId`, `status`). |

## `@quoravel/orm`

| Ekspor | Keterangan |
| :--- | :--- |
| `Connection` | `open(config)`, `table(name)`, `raw`, `statement`, `transaction`, `close`. |
| `QueryBuilder` | `select`, `where`, `orWhere`, `whereIn`, `whereNull`, `orderBy`, `limit`, `offset`, `get`, `first`, `count`, `insert`, `insertGetId`, `update`, `delete`, `toSql`. |
| `Grammar` | Kompilasi SQL berparameter; identifier divalidasi dan di-quote. |
| `SqliteDriver`, `PostgresDriver` | Driver bawaan (peer dependency opsional). |
| `Migrator` | `run`, `rollback`, `status`, `pending`, `applied`; advisory lock PostgreSQL. |
| `Model` | Lapisan model dasar (`table`, `setConnection`, `query`, `find`, `all`, `where`, `create`). |

## `@quoravel/security`

| Ekspor | Keterangan |
| :--- | :--- |
| `Encrypter` | AES-256-GCM + rotasi kunci (`APP_PREVIOUS_KEYS`). |
| `PasswordHasher` | Argon2id (argon2 opsional) / scrypt fallback, verify + needsRehash. |
| `CsrfManager`, `csrfMiddleware` | Token per sesi, header `X-CSRF-Token` atau `_token`. |
| `Session`, `SessionManager`, `MemorySessionStore`, `DatabaseSessionStore`, `sessionMiddleware` | Sesi berbasis cookie `HttpOnly`, rotasi ID. |
| `signValue`, `unsignValue` | Cookie bertanda tangan HMAC-SHA256. |
| `AuthManager`, `requireAuth` | Guard login/logout dasar. |
| `securityHeaders`, `cors`, `rateLimit`, `bodyLimit` | Middleware keamanan. |

## `@quoravel/cli` (`quora`)

`new`, `dev`, `build`, `migrate`, `migrate:rollback`, `version`, `help`. Lihat [QUICKSTART](QUICKSTART.md).

## Paket ekosistem tambahan

Ringkasan ekspor utama; detail per paket ada di README masing-masing dan katalog [`PACKAGES.md`](PACKAGES.md).

| Paket | Ekspor utama |
| :--- | :--- |
| `@quoravel/kernel` | `Kernel`, `createKernel`, `KERNEL_HOOKS`, `KernelPhase`. |
| `@quoravel/container` | `createToken`, `createContainer`, `injectable`, `bindIf`, `resolveAll`, `lazy`. |
| `@quoravel/config` | `defineConfig`, `mergeConfig`, `ConfigLoader`, `createConfig`, `getPath`, `setPath`, `hasPath`. |
| `@quoravel/events` | `EventDispatcher`, `createEvents`, `matchesEvent`, `EventEnvelope`, `Subscription`. |
| `@quoravel/hooks` | `HookRegistry`, `createHooks`, `HookOptions`, `Unhook`. |
| `@quoravel/router` | `defineRoutes`, `resource`, `apiResource`, `ResourceController`, `ResourceOptions`. |
| `@quoravel/middleware` | `compose`, `defineMiddleware`, `when`, `only`, `except`, `MiddlewareRegistry`. |
| `@quoravel/api` | `ok`, `created`, `accepted`, `noContent`, `fail`, `notFound`, `unauthorized`, `forbidden`, `validationFailed`, `paginate`, `apiResource`, `ApiResource`, `bearerToken`. |
| `@quoravel/database` | `DatabaseManager`, `createDatabase`, `defineConnection`, `ConnectionConfig`, `DriverFactory`. |
| `@quoravel/auth` | `Guard`, `TokenGuard`, `AuthManager`, `createAuthManager`, `decodeTokenPayload`, `isTokenExpired`. |
| `@quoravel/authorization` | `AuthorizationManager`, `createAuthorization`, `UserAuthorization`, `AuthorizationError`. |
| `@quoravel/validation` | `Schema`, `string`, `number`, `boolean`, `literal`, `enumOf`, `array`, `object`, `record`, `union`, `any`, `unknown`, `ValidationError`, `issuesToFields`, `fromFormData`. |
| `@quoravel/forms` | `createForm`, `Form`, `FormField`, `BoundField`, `FormOptions`. |
| `@quoravel/client` | `HttpClient`, `createClient`, `HttpError`, `RequestInterceptor`, `QueryParams`. |
| `@quoravel/state` | `createStore`, `defineStore`, `Store`, `SignalState`, `PersistOptions`. |
| `@quoravel/router-client` | `ClientRouter`, `createRouter`, `createBrowserHistory`, `createMemoryHistory`, `matchPath`, `NavigationGuard`. |
| `@quoravel/testing` | `createTestContext`, `createTestSession`, `createTestContainer`, `createTestApplication`, `readJson`, `readText`, `expectStatus`. |
| `@quoravel/logger` | `Logger`, `createLogger`, `LoggerManager`, `consoleSink`, `jsonSink`, `memorySink`, `formatPretty`, `formatJson`. |
| `@quoravel/cache` | `CacheManager`, `createCache`, `MemoryStore`, `CacheStore`, `CacheEntry`. |
| `@quoravel/queue` | `Queue`, `createQueue`, `MemoryQueueDriver`, `QueueDriver`, `Job`, `JobHandler`. |
| `@quoravel/realtime` | `RealtimeHub`, `createRealtime`, `Channel`, `PresenceChannel`, `attachSocket`, `SocketLike`. |
