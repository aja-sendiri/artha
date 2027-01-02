import { afterEach, describe, expect, test } from 'bun:test';
import { ApiError, apiRequest } from '@/lib/api-client';

const originalFetch = globalThis.fetch;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

describe('apiRequest fallback error messages', () => {
  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  test('throws Indonesian message for invalid request path', async () => {
    await expect(apiRequest('//evil.example/api', isRecord)).rejects.toMatchObject({
      name: 'ApiError',
      code: 'INVALID_PATH',
      status: 0,
      message: 'Jalur permintaan API tidak valid',
    } satisfies Partial<ApiError>);
  });

  test('throws Indonesian message for invalid JSON response', async () => {
    globalThis.fetch = async () =>
      new Response('not-json', {
        status: 200,
        headers: { 'Content-Type': 'text/plain' },
      });

    await expect(apiRequest('/api/health', isRecord, { silent: true })).rejects.toMatchObject({
      name: 'ApiError',
      code: 'INVALID_JSON',
      status: 200,
      message: 'Respons JSON dari server tidak valid',
    } satisfies Partial<ApiError>);
  });

  test('throws Indonesian message for invalid API envelope', async () => {
    globalThis.fetch = async () =>
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });

    await expect(apiRequest('/api/health', isRecord, { silent: true })).rejects.toMatchObject({
      name: 'ApiError',
      code: 'INVALID_ENVELOPE',
      status: 200,
      message: 'Format respons API tidak valid',
    } satisfies Partial<ApiError>);
  });
});
