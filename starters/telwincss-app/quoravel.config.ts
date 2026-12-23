import type { QuoravelConfig } from '@quoravel/cli';

const config: QuoravelConfig = {
  server: 'server.ts',
  port: Number(process.env.PORT ?? 3000),
};

export default config;
