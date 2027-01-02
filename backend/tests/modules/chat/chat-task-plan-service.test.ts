import { describe, expect, test } from 'bun:test';
import type {
  AgentRunEventRecord,
  AgentRunRecord,
} from '../../../src/modules/chat/agent/agent.dto.js';
import type {
  ChatRepository,
  ConversationRecord,
  TaskPlanSnapshot,
} from '../../../src/modules/chat/chat.dto.js';
import {
  toConversationDetailResource,
  toRunDetailResource,
} from '../../../src/modules/chat/chat.resource.js';
import {
  extractHitMaxStepsFromEvents,
  extractReasoningStepsFromEvents,
  extractTaskPlanFromEvents,
  getConversationDetail,
  getRunDetail,
} from '../../../src/modules/chat/chat.service.js';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const WORKSPACE_ID = '22222222-2222-4222-8222-222222222222';
const CONVERSATION_ID = '33333333-3333-4333-8333-333333333333';
const RUN_ID = '44444444-4444-4444-8444-444444444444';
const MESSAGE_ID = '55555555-5555-4555-8555-555555555555';
const NOW_ISO = '2027-01-01T10:00:00.000Z';

function makeEvent(
  seq: number,
  eventType: string,
  payload: Record<string, unknown>,
): AgentRunEventRecord {
  return {
    id: `ev-${seq}`,
    run_id: RUN_ID,
    user_id: USER_ID,
    workspace_id: WORKSPACE_ID,
    seq,
    event_type: eventType,
    payload,
    created_at: NOW_ISO,
  };
}

function makeConversation(): ConversationRecord {
  return {
    id: CONVERSATION_ID,
    user_id: USER_ID,
    workspace_id: WORKSPACE_ID,
    title: 'Rekonsiliasi stok',
    status: 'active',
    mode: 'manual',
    metadata: {},
    created_at: NOW_ISO,
    updated_at: NOW_ISO,
  };
}

function makeRun(): AgentRunRecord {
  return {
    id: RUN_ID,
    conversation_id: CONVERSATION_ID,
    user_id: USER_ID,
    workspace_id: WORKSPACE_ID,
    trigger_message_id: MESSAGE_ID,
    assistant_message_id: null,
    status: 'completed',
    mode: 'manual',
    provider: 'openai-compatible',
    model: 'test-model',
    steps_used: 3,
    input_tokens: 120,
    output_tokens: 60,
    error_message: null,
    idempotency_key: 'run:key-1',
    metadata: {},
    started_at: NOW_ISO,
    completed_at: NOW_ISO,
    cancelled_at: null,
    created_at: NOW_ISO,
    updated_at: NOW_ISO,
  };
}

function makeRepo(overrides: Partial<ChatRepository>): ChatRepository {
  return {
    async createConversation() {
      throw new Error('unused');
    },
    async listConversations() {
      return [];
    },
    async findConversationById() {
      return null;
    },
    async listMessages() {
      return [];
    },
    async findLatestRunForConversation() {
      return null;
    },
    async findExistingRunByIdempotencyKey() {
      return null;
    },
    async countRunsSince() {
      return 0;
    },
    async enqueueMessageRunAtomic() {
      throw new Error('unused');
    },
    async findRunById() {
      return null;
    },
    async listToolCallsForRun() {
      return [];
    },
    async cancelRun() {
      return null;
    },
    async listRunEventsAfter() {
      return [];
    },
    ...overrides,
  };
}

describe('extractTaskPlanFromEvents', () => {
  test('returns null when no plan_updated event exists', () => {
    expect(
      extractTaskPlanFromEvents([
        makeEvent(1, 'step_completed', { step_number: 1, reasoning: 'Awal' }),
      ]),
    ).toBeNull();
  });

  test('selects latest valid plan_updated event by seq even when unsorted', () => {
    const plan = extractTaskPlanFromEvents([
      makeEvent(4, 'plan_updated', {
        step_number: 2,
        summary: 'Tahap akhir',
        items: [
          { id: 'read', title: 'Baca produk', status: 'completed' },
          {
            id: 'draft',
            title: 'Buat draf PO',
            status: 'in_progress',
            note: 'Menunggu konfirmasi harga',
          },
        ],
      }),
      makeEvent(2, 'plan_updated', {
        step_number: 1,
        summary: 'Tahap awal',
        items: [{ id: 'read', title: 'Baca produk', status: 'pending' }],
      }),
    ]);

    expect(plan).toEqual({
      step_number: 2,
      summary: 'Tahap akhir',
      items: [
        { id: 'read', title: 'Baca produk', status: 'completed' },
        {
          id: 'draft',
          title: 'Buat draf PO',
          status: 'in_progress',
          note: 'Menunggu konfirmasi harga',
        },
      ],
    });
  });

  test('ignores malformed plan_updated events and falls back to last valid snapshot', () => {
    const valid = makeEvent(1, 'plan_updated', {
      step_number: 1,
      summary: null,
      items: [{ id: 's1', title: 'Cek stok', status: 'completed', note: null }],
    });
    const malformedCases = [
      makeEvent(2, 'plan_updated', {
        step_number: 0,
        summary: 'Invalid step',
        items: [{ id: 's1', title: 'A', status: 'pending' }],
      }),
      makeEvent(3, 'plan_updated', {
        step_number: 1.5,
        summary: 'Float step',
        items: [{ id: 's1', title: 'A', status: 'pending' }],
      }),
      makeEvent(4, 'plan_updated', {
        step_number: 2,
        items: [{ id: 's1', title: 'Missing summary', status: 'pending' }],
      }),
      makeEvent(5, 'plan_updated', {
        step_number: 2,
        summary: 's'.repeat(201),
        items: [{ id: 's1', title: 'A', status: 'pending' }],
      }),
      makeEvent(6, 'plan_updated', {
        step_number: 2,
        summary: null,
        items: [],
      }),
      makeEvent(7, 'plan_updated', {
        step_number: 2,
        summary: null,
        items: Array.from({ length: 9 }, (_, index) => ({
          id: `i-${index}`,
          title: 'Too many',
          status: 'pending',
        })),
      }),
      makeEvent(8, 'plan_updated', {
        step_number: 2,
        summary: null,
        items: [{ id: 'i-1', title: 'Bad status', status: 'done' }],
      }),
      makeEvent(9, 'plan_updated', {
        step_number: 2,
        summary: null,
        items: [{ id: 'i'.repeat(41), title: 'Long id', status: 'pending' }],
      }),
      makeEvent(10, 'plan_updated', {
        step_number: 2,
        summary: null,
        items: [{ id: 'i-1', title: 't'.repeat(141), status: 'pending' }],
      }),
      makeEvent(11, 'plan_updated', {
        step_number: 2,
        summary: null,
        items: [
          {
            id: 'i-1',
            title: 'Long note',
            status: 'pending',
            note: 'n'.repeat(241),
          },
        ],
      }),
      makeEvent(12, 'plan_updated', {
        step_number: 2,
        summary: null,
        items: [{ id: '\u0000\u200B', title: 'Blank id', status: 'pending' }],
      }),
      makeEvent(13, 'plan_updated', {
        step_number: 2,
        summary: null,
        items: [{ id: 'STEP_1', title: 'Uppercase id', status: 'pending' }],
      }),
      makeEvent(14, 'plan_updated', {
        step_number: 2,
        summary: null,
        items: [{ id: 'step 1', title: 'Space in id', status: 'pending' }],
      }),
      makeEvent(15, 'plan_updated', {
        step_number: 2,
        summary: null,
        items: [{ id: 'step\u0000_1', title: 'Control in id', status: 'pending' }],
      }),
      makeEvent(16, 'plan_updated', {
        step_number: 2,
        summary: null,
        items: [
          { id: 'dup', title: 'Pertama', status: 'pending' },
          { id: 'dup', title: 'Kedua', status: 'completed' },
        ],
      }),
    ];

    expect(extractTaskPlanFromEvents([valid, ...malformedCases])).toEqual({
      step_number: 1,
      summary: null,
      items: [{ id: 's1', title: 'Cek stok', status: 'completed', note: null }],
    });
    expect(extractTaskPlanFromEvents(malformedCases)).toBeNull();
  });

  test('scrubs secrets, urls, and control or bidi characters defensively', () => {
    const plan = extractTaskPlanFromEvents([
      makeEvent(1, 'plan_updated', {
        step_number: 1,
        summary: 'Cek\u202E https://secret.example/x?token=abc',
        items: [
          {
            id: 'step_1',
            title: 'Gunakan Bearer eyJhbGciOiJIUzI1NiJ9.abcdefg12345',
            status: 'blocked',
            note: 'Kunci sk-1234567890abcdef tidak valid',
          },
          {
            id: 'step_2',
            title: 'Cek hasil',
            status: 'pending',
            note: '  \u200B\u0007  ',
          },
        ],
      }),
    ]);

    expect(plan).toEqual({
      step_number: 1,
      summary: 'Cek [url]',
      items: [
        {
          id: 'step_1',
          title: 'Gunakan Bearer [redacted]',
          status: 'blocked',
          note: 'Kunci [redacted] tidak valid',
        },
        {
          id: 'step_2',
          title: 'Cek hasil',
          status: 'pending',
          note: null,
        },
      ],
    });
  });
});

describe('extractHitMaxStepsFromEvents', () => {
  test('reads hit_max_steps strictly from latest run_completed event', () => {
    expect(extractHitMaxStepsFromEvents([])).toBe(false);
    expect(
      extractHitMaxStepsFromEvents([
        makeEvent(1, 'run_completed', { hit_max_steps: 'true' }),
      ]),
    ).toBe(false);
    expect(
      extractHitMaxStepsFromEvents([
        makeEvent(1, 'run_completed', { hit_max_steps: 1 }),
      ]),
    ).toBe(false);
    expect(
      extractHitMaxStepsFromEvents([
        makeEvent(2, 'run_completed', { hit_max_steps: true }),
      ]),
    ).toBe(true);
    expect(
      extractHitMaxStepsFromEvents([
        makeEvent(5, 'run_completed', { hit_max_steps: false }),
        makeEvent(2, 'run_completed', { hit_max_steps: true }),
      ]),
    ).toBe(false);
  });
});

describe('extractReasoningStepsFromEvents', () => {
  test('passes through reasoning up to 1000 chars and caps longer text', () => {
    const medium = 'A'.repeat(750);
    const oversized = `Bearer eyJhbGciOiJIUzI1NiJ9.abcdefg12345 ${'B'.repeat(1100)}`;

    const steps = extractReasoningStepsFromEvents([
      makeEvent(1, 'step_completed', { step_number: 1, reasoning: medium }),
      makeEvent(2, 'step_completed', { step_number: 2, reasoning: oversized }),
    ]);

    expect(steps[0]).toEqual({ step_number: 1, text: medium });
    expect(steps[1]?.step_number).toBe(2);
    expect(steps[1]?.text.startsWith('Bearer [redacted]')).toBe(true);
    expect(steps[1]?.text.length).toBe(1000);
    expect(steps[1]?.text.endsWith('...')).toBe(true);
  });
});

describe('chat detail hydration and resource serialization', () => {
  test('getConversationDetail and getRunDetail populate task plan and hitMaxSteps', async () => {
    const events: AgentRunEventRecord[] = [
      makeEvent(1, 'plan_updated', {
        step_number: 1,
        summary: 'Memeriksa data',
        items: [{ id: 'p1', title: 'Ambil produk', status: 'completed' }],
      }),
      makeEvent(2, 'step_completed', {
        step_number: 1,
        reasoning: 'R'.repeat(650),
      }),
      makeEvent(3, 'run_completed', {
        assistant_message_id: MESSAGE_ID,
        steps_used: 3,
        hit_max_steps: true,
      }),
    ];

    const repo = makeRepo({
      async findConversationById() {
        return makeConversation();
      },
      async findLatestRunForConversation() {
        return makeRun();
      },
      async findRunById() {
        return makeRun();
      },
      async listRunEventsAfter() {
        return events;
      },
    });

    const expectedPlan: TaskPlanSnapshot = {
      step_number: 1,
      summary: 'Memeriksa data',
      items: [{ id: 'p1', title: 'Ambil produk', status: 'completed' }],
    };

    const convDetail = await getConversationDetail(
      CONVERSATION_ID,
      USER_ID,
      WORKSPACE_ID,
      50,
      repo,
    );
    expect(convDetail.latestRunTaskPlan).toEqual(expectedPlan);
    expect(convDetail.latestRunHitMaxSteps).toBe(true);
    expect(convDetail.latestRunReasoningSteps?.[0]?.text).toHaveLength(650);

    const convResource = toConversationDetailResource(convDetail);
    expect(convResource.latest_run_task_plan).toEqual(expectedPlan);
    expect(convResource.latest_run_hit_max_steps).toBe(true);

    const runDetail = await getRunDetail(RUN_ID, USER_ID, WORKSPACE_ID, repo);
    expect(runDetail.taskPlan).toEqual(expectedPlan);
    expect(runDetail.hitMaxSteps).toBe(true);

    const runResource = toRunDetailResource(runDetail);
    expect(runResource.task_plan).toEqual(expectedPlan);
    expect(runResource.hit_max_steps).toBe(true);
  });

  test('getConversationDetail returns null plan and false hitMaxSteps when no run exists', async () => {
    const repo = makeRepo({
      async findConversationById() {
        return makeConversation();
      },
    });

    const convDetail = await getConversationDetail(
      CONVERSATION_ID,
      USER_ID,
      WORKSPACE_ID,
      50,
      repo,
    );
    expect(convDetail.latestRunTaskPlan).toBeNull();
    expect(convDetail.latestRunHitMaxSteps).toBe(false);

    const convResource = toConversationDetailResource(convDetail);
    expect(convResource.latest_run_task_plan).toBeNull();
    expect(convResource.latest_run_hit_max_steps).toBe(false);
  });

  test('resource mappers omit undefined conversation fields and default run fields', () => {
    const convResource = toConversationDetailResource({
      conversation: makeConversation(),
      messages: [],
      latestRun: null,
    });
    expect('latest_run_task_plan' in convResource).toBe(false);
    expect('latest_run_hit_max_steps' in convResource).toBe(false);

    const runResource = toRunDetailResource({
      run: makeRun(),
      toolCalls: [],
    });
    expect(runResource.task_plan).toBeNull();
    expect(runResource.hit_max_steps).toBe(false);
  });
});
