import { createProviderRegistry, QAEProvider } from '@quoravel/ai-core';

const model = process.env.QAE_MODEL ?? 'qwen2.5:7b';

/** Server-only provider. Never expose QAE_API_KEY to browser bundles. */
export const ai = createProviderRegistry([
  new QAEProvider({
    baseUrl: process.env.QAE_BASE_URL ?? 'http://127.0.0.1:8765',
    ...(process.env.QAE_API_KEY ? { apiKey: process.env.QAE_API_KEY } : {}),
    models: [model],
  }),
]);

export const defaultAIModel = model;
