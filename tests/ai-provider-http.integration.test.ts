import { once } from 'node:events';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { createAnthropicProvider } from '../packages/provider-anthropic/src/index.js';
import { createGoogleGeminiProvider } from '../packages/provider-google/src/index.js';
import { createOllamaProvider } from '../packages/provider-ollama/src/index.js';
import { createOpenAICompatibleProvider } from '../packages/provider-openai-compatible/src/index.js';

type RequestHandler = (request: IncomingMessage, response: ServerResponse) => void | Promise<void>;

const servers: Server[] = [];

async function startServer(handler: RequestHandler): Promise<{ baseURL: string; close: () => Promise<void> }> {
  const server = createServer((request, response) => { void handler(request, response); });
  servers.push(server);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address() as AddressInfo;
  return {
    baseURL: `http://127.0.0.1:${address.port}`,
    close: async () => {
      server.closeAllConnections();
      await new Promise<void>((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
      });
      const index = servers.indexOf(server);
      if (index >= 0) servers.splice(index, 1);
    },
  };
}

async function readBody(request: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(Buffer.from(chunk));
  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>;
}

afterEach(async () => {
  await Promise.all(servers.splice(0).map(async (server) => {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }));
});

describe('AI provider adapters over real local HTTP', () => {
  it('sends OpenAI-compatible completion and consumes SSE over HTTP', async () => {
    const received: { url?: string; authorization?: string; body?: Record<string, unknown> } = {};
    const server = await startServer(async (request, response) => {
      received.url = request.url;
      received.authorization = request.headers.authorization;
      received.body = await readBody(request);
      response.writeHead(200, { 'content-type': 'text/event-stream' });
      response.end([
        `data: ${JSON.stringify({ choices: [{ delta: { content: 'HTTP ' }, finish_reason: null }] })}`,
        `data: ${JSON.stringify({ choices: [{ delta: { content: 'berhasil' }, finish_reason: null }] })}`,
        `data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: 'stop' }] })}`,
        'data: [DONE]',
        '',
        '',
      ].join('\\n'));
    });
    try {
      const provider = createOpenAICompatibleProvider({
        id: 'openai-local', baseURL: server.baseURL + '/v1', apiKey: 'local-test-key', models: ['test-model'],
      });
      const chunks = [];
      for await (const chunk of provider.stream!({
        model: 'test-model', messages: [{ role: 'user', content: 'uji HTTP' }],
      })) chunks.push(chunk);
      expect(received.url).toBe('/v1/chat/completions');
      expect(received.authorization).toBe('Bearer local-test-key');
      expect(received.body).toMatchObject({ model: 'test-model', stream: true });
      expect(chunks).toEqual([
        { delta: 'HTTP ', done: false },
        { delta: 'berhasil', done: false },
        { delta: '', done: true },
      ]);
    } finally {
      await server.close();
    }
  });

  it('sends Anthropic Messages API headers and parses a real HTTP response', async () => {
    const received: { url?: string; apiKey?: string; version?: string; body?: Record<string, unknown> } = {};
    const server = await startServer(async (request, response) => {
      received.url = request.url;
      received.apiKey = request.headers['x-api-key'] as string | undefined;
      received.version = request.headers['anthropic-version'] as string | undefined;
      received.body = await readBody(request);
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify({
        model: 'claude-test', content: [{ type: 'text', text: 'jawaban lokal' }],
        stop_reason: 'end_turn', usage: { input_tokens: 3, output_tokens: 2 },
      }));
    });
    try {
      const provider = createAnthropicProvider({
        id: 'anthropic-local', apiKey: 'local-test-key', baseURL: server.baseURL, models: ['claude-test'],
      });
      await expect(provider.complete({
        model: 'claude-test',
        messages: [{ role: 'system', content: 'ringkas' }, { role: 'user', content: 'uji HTTP' }],
      })).resolves.toMatchObject({ content: 'jawaban lokal', usage: { inputTokens: 3, outputTokens: 2 } });
      expect(received.url).toBe('/v1/messages');
      expect(received.apiKey).toBe('local-test-key');
      expect(received.version).toBeTruthy();
      expect(received.body).toMatchObject({
        model: 'claude-test', system: 'ringkas', messages: [{ role: 'user', content: 'uji HTTP' }],
      });
    } finally {
      await server.close();
    }
  });

  it('sends Gemini generateContent requests and parses the local HTTP response', async () => {
    const received: { url?: string; apiKey?: string; body?: Record<string, unknown> } = {};
    const server = await startServer(async (request, response) => {
      received.url = request.url;
      received.apiKey = request.headers['x-goog-api-key'] as string | undefined;
      received.body = await readBody(request);
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify({
        candidates: [{ content: { parts: [{ text: 'Gemini lokal' }] }, finishReason: 'STOP' }],
        usageMetadata: { promptTokenCount: 4, candidatesTokenCount: 2 },
      }));
    });
    try {
      const provider = createGoogleGeminiProvider({
        id: 'google-local', apiKey: 'local-test-key', baseURL: server.baseURL + '/v1beta', models: ['gemini-test'],
      });
      await expect(provider.complete({
        model: 'gemini-test', messages: [{ role: 'user', content: 'uji HTTP' }],
      })).resolves.toMatchObject({ content: 'Gemini lokal', usage: { inputTokens: 4, outputTokens: 2 } });
      expect(received.url).toBe('/v1beta/models/gemini-test:generateContent');
      expect(received.apiKey).toBe('local-test-key');
      expect(received.body).toMatchObject({
        contents: [{ role: 'user', parts: [{ text: 'uji HTTP' }] }],
      });
    } finally {
      await server.close();
    }
  });

  it('sends Ollama /api/chat requests and consumes NDJSON over HTTP', async () => {
    const received: { url?: string; body?: Record<string, unknown> } = {};
    const server = await startServer(async (request, response) => {
      received.url = request.url;
      received.body = await readBody(request);
      response.writeHead(200, { 'content-type': 'application/x-ndjson' });
      response.end([
        JSON.stringify({ message: { content: 'Ollama ' }, done: false }),
        JSON.stringify({ message: { content: 'lokal' }, done: false }),
        JSON.stringify({ message: { content: '' }, done: true }),
        '',
      ].join('\\n'));
    });
    try {
      const provider = createOllamaProvider({
        id: 'ollama-local', baseURL: server.baseURL, models: ['llama-test'],
      });
      const chunks = [];
      for await (const chunk of provider.stream!({
        model: 'llama-test', messages: [{ role: 'user', content: 'uji HTTP' }],
      })) chunks.push(chunk);
      expect(received.url).toBe('/api/chat');
      expect(received.body).toMatchObject({ model: 'llama-test', stream: true });
      expect(chunks).toEqual([
        { delta: 'Ollama ', done: false },
        { delta: 'lokal', done: false },
        { delta: '', done: true },
      ]);
    } finally {
      await server.close();
    }
  });
});
