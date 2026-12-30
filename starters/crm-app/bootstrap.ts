import { loadEnvironment } from '@quoravel/core';

/** Load .env before imported config modules evaluate process.env. */
loadEnvironment(process.cwd());
