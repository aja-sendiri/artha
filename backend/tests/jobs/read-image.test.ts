import { afterEach, describe, expect, test } from 'bun:test';
import { createReadImageJobHandler, imageReadingSchema } from '../../src/jobs/handlers/read-image.js';
import type { JobRecord, ReadImageJobPayload } from '../../src/jobs/job-queue.dto.js';
import { enqueuePendingImages } from '../../src/jobs/read-image-scheduler.js';
import { extractWithRepair, getLanguageModel } from '../../src/lib/ai.js';
import type { ContextFileRowDto, ContextsRepository } from '../../src/modules/contexts/contexts.dto.js';

const USER = '22222222-2222-4222-8222-222222222222';
const WORKSPACE = 'aaaaaaa1-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const FILE = '11111111-1111-4111-8111-111111111111';
const IMAGE_URL = 'https://storage.example.com/nota.jpg?token=x';
const PAYLOAD = { context_file_id: FILE, user_id: USER, workspace_id: WORKSPACE };

const READING = {
  is_receipt: true,
  merchant: 'Toko Contoh',
  date: '2026-12-27',
  reference_no: null,
  items: [{ name: 'Gula', qty: 2, unit: 'kg', unit_price: 15000, subtotal: 30000 }],
  total_amount: 30000,
  text: 'Gula 2 kg 30.000',
  confidence: 88,
};

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

function setup(file: Partial<ContextFileRowDto> = {}, read = async () => READING) {
  const row = {
    id: FILE,
    user_id: USER,
    workspace_id: WORKSPACE,
    source_type: 'image',
    storage_path: `${USER}/${WORKSPACE}/nota.jpg`,
    mime_type: 'image/jpeg',
    ai_status: 'pending',
    ai_extracted_json: null,
    ai_confidence: null,
    error_message: null,
    ...file,
  } as ContextFileRowDto;
  const statuses: string[] = [];
  let reads = 0;
  const repo = {
    async findById(id: string, userId: string, workspaceId: string) {
      return id === FILE && userId === USER && workspaceId === WORKSPACE ? row : null;
    },
    async updateAiResult(_id: string, _user: string, _workspace: string, result: object) {
      Object.assign(row, result);
      statuses.push(row.ai_status);
    },
    async createSignedDownloadUrl() {
      return IMAGE_URL;
    },
  } as unknown as ContextsRepository;
  const handler = createReadImageJobHandler({
    repo,
    readImage: async () => {
      reads += 1;
      return read();
    },
  });
  const run = (payload: object = PAYLOAD, attempts = 1, signal = new AbortController().signal) =>
    handler({
      workerId: 'w',
      signal,
      job: { payload, attempts, max_attempts: 5 } as unknown as JobRecord,
    });
  return { row, statuses, run, readCount: () => reads };
}

describe('read_image worker', () => {
  test('stores the reading and moves through processing to completed', async () => {
    const ctx = setup();
    await ctx.run();
    expect(ctx.statuses).toEqual(['processing', 'completed']);
    expect(ctx.row.ai_confidence).toBe(88);
    expect(ctx.row.ai_extracted_json).toMatchObject({
      kind: 'image',
      merchant: 'Toko Contoh',
      total_amount: 30000,
    });
  });

  test('marks the file failed only on the last attempt and hides provider details', async () => {
    const failing = async () => {
      throw new Error('provider secret detail');
    };
    const retrying = setup({}, failing);
    await expect(retrying.run(PAYLOAD, 1)).rejects.toThrow();
    expect(retrying.row.ai_status).toBe('processing');

    const last = setup({}, failing);
    await expect(last.run(PAYLOAD, 5)).rejects.toThrow();
    expect(last.row.ai_status).toBe('failed');
    expect(last.row.error_message).toBe('Gambar belum berhasil dibaca AI.');

    const lostLease = setup();
    await expect(lostLease.run(PAYLOAD, 5, AbortSignal.abort())).rejects.toThrow();
    expect(lostLease.row.ai_status).toBe('processing');
  });

  test('never reads completed, foreign, or wrongly stored files', async () => {
    const completed = setup({ ai_status: 'completed' });
    await completed.run();
    const foreign = setup();
    await foreign.run({ ...PAYLOAD, user_id: WORKSPACE });
    const wrongPath = setup({ storage_path: `${WORKSPACE}/${WORKSPACE}/nota.jpg` });
    await wrongPath.run();
    expect(wrongPath.row.ai_status).toBe('failed');
    for (const ctx of [completed, foreign, wrongPath]) {
      expect(ctx.readCount()).toBe(0);
    }
    await expect(setup().run({ context_file_id: 'x' })).rejects.toThrow(
      'Invalid read_image job payload.',
    );
  });

  test('scanner enqueues each pending image with its owner', async () => {
    const enqueued: ReadImageJobPayload[] = [];
    await enqueuePendingImages(
      {
        async enqueueReadImage(payload) {
          enqueued.push(payload);
          return {} as JobRecord;
        },
      },
      {
        async listPendingImages() {
          return [{ id: FILE, user_id: USER, workspace_id: WORKSPACE }];
        },
      },
    );
    expect(enqueued).toEqual([PAYLOAD]);
  });

  test('sends image bytes to an OpenAI-compatible vision model and keeps them on repair', async () => {
    const bodies: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url.startsWith('https://storage.example.com/')) {
        return new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), {
          headers: { 'Content-Type': 'image/jpeg' },
        });
      }
      bodies.push(String(init?.body));
      return Response.json({
        id: 'c',
        created: 1,
        model: 'vision-test',
        choices: [
          {
            index: 0,
            finish_reason: 'stop',
            message: {
              role: 'assistant',
              content: bodies.length === 1 ? 'bukan json' : JSON.stringify(READING),
            },
          },
        ],
        usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
      });
    }) as typeof fetch;

    const result = await extractWithRepair({
      model: getLanguageModel({
        aiProvider: 'openai-compatible',
        aiBaseUrl: 'https://ai.example.com/v1',
        aiApiKey: 'test-key',
        aiModel: 'vision-test',
      }),
      schema: imageReadingSchema,
      prompt: 'Read this image.',
      imageUrl: new URL(IMAGE_URL),
    });

    expect(result).toEqual(READING);
    expect(bodies).toHaveLength(2);
    for (const body of bodies) {
      expect(body).toContain('"type":"image_url"');
      expect(body).toContain('data:image/jpeg;base64,/9j/4A==');
      expect(body).not.toContain('token=x');
    }
  });
});
