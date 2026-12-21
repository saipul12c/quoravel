export const securityConfig = {
  sessionDriver: (process.env.SESSION_DRIVER ??
    (process.env.APP_ENV === 'production' ? 'database' : 'memory')) as 'memory' | 'database',
  sessionLifetimeSeconds: Number(process.env.SESSION_LIFETIME ?? 7200),
  secureCookies: process.env.APP_ENV === 'production',
  trustedProxies: (process.env.TRUSTED_PROXIES ?? '')
    .split(',')
    .map((proxy) => proxy.trim())
    .filter((proxy) => proxy.length > 0),
};
