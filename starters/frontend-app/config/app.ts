import { getApplicationEnvironment } from '@quoravel/core';

export const appConfig = {
  name: process.env.APP_NAME ?? 'Quoravel Frontend',
  url: process.env.APP_URL ?? 'http://localhost:3000',
  env: getApplicationEnvironment(),
};
