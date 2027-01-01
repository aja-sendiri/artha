import { describe, expect, test } from 'bun:test';
import { tool } from 'ai';
import { z } from 'zod';
import {
  buildToolCallFingerprint,
  createToolLoopGuard,
  sortedJson,
  wrapToolWithLoopGuard,
  type LoopDetectionEvent,
} from '../../../src/modules/chat/agent/run-loop-guard.js';
import { sanitizeReasoningText } from '../../../src/modules/chat/agent/run-reasoning.helper.js';

describe('run-loop-guard', () => {
  test('builds canonical fingerprints independent of key order and tolerates cyclic objects', () => {
    expect(buildToolCallFingerprint('read_products', { b: 2, a: 1 })).toBe(
      buildToolCallFingerprint('read_products', { a: 1, b: 2 }),
    );
    const cyclic: Record<string, unknown> = { name: 'loop' };
    cyclic.self = cyclic;
    expect(sortedJson(cyclic)).toContain('[circular]');
  });

  test('warns on first repeated identical call and stops on second consecutive repeat', () => {
    const guard = createToolLoopGuard({ maxIdenticalCalls: 2, maxIdenticalErrors: 2 });

    const first = guard.checkCall('read_products', { limit: 5, query: 'kopi' }, 1);
    expect(first.action).toBe('allow');
    expect(first.event).toBeNull();
    expect(guard.shouldStop()).toBe(false);

    const second = guard.checkCall('read_products', { query: 'kopi', limit: 5 }, 2);
    expect(second.action).toBe('warn');
    expect(second.repeatCount).toBe(2);
    expect(second.feedback).not.toBeNull();
    expect(second.event).toEqual({
      step_number: 2,
      tool_name: 'read_products',
      repeat_count: 2,
      action: 'warn',
    });
    expect(guard.shouldStop()).toBe(false);

    const third = guard.checkCall('read_products', { limit: 5, query: 'kopi' }, 3);
    expect(third.action).toBe('stop');
    expect(third.repeatCount).toBe(3);
    expect(third.event).toEqual({
      step_number: 3,
      tool_name: 'read_products',
      repeat_count: 3,
      action: 'stop',
    });
    expect(guard.shouldStop()).toBe(true);
  });

  test('does not block update_task_plan progress updates with different statuses', () => {
    const guard = createToolLoopGuard({ maxIdenticalCalls: 2 });

    expect(
      guard.checkCall('update_task_plan', { items: [{ id: 'a', status: 'pending' }] }, 1).action,
    ).toBe('allow');
    expect(
      guard.checkCall('update_task_plan', { items: [{ id: 'a', status: 'in_progress' }] }, 2).action,
    ).toBe('allow');
    expect(
      guard.checkCall('update_task_plan', { items: [{ id: 'a', status: 'completed' }] }, 3).action,
    ).toBe('allow');
    expect(guard.shouldStop()).toBe(false);
  });

  test('tracks repeated identical errors and resets streak on success', () => {
    const guard = createToolLoopGuard({ maxIdenticalCalls: 2, maxIdenticalErrors: 2 });

    expect(guard.recordFailure('read_google_sheet', 'Koneksi Google belum aktif.', 1).action).toBe('allow');
    guard.recordSuccess();
    expect(guard.recordFailure('read_google_sheet', 'Koneksi Google belum aktif.', 2).action).toBe('allow');
    const warn = guard.recordFailure('read_google_sheet', 'Koneksi Google belum aktif.', 3);
    expect(warn.action).toBe('warn');
    expect(guard.shouldStop()).toBe(false);

    const stop = guard.recordFailure('read_google_sheet', 'Koneksi Google belum aktif.', 4);
    expect(stop.action).toBe('stop');
    expect(guard.shouldStop()).toBe(true);
  });

  test('wrapToolWithLoopGuard skips duplicate execution and surfaces warn then stop events', async () => {
    const events: LoopDetectionEvent[] = [];
    let executions = 0;
    const rawTool = tool({
      description: 'Dummy tool',
      inputSchema: z.object({ query: z.string() }),
      execute: async (input) => {
        executions += 1;
        return { ok: false, error: `Gagal memuat ${input.query === '' ? 'kosong' : 'data'}` };
      },
    });
    const guard = createToolLoopGuard({ maxIdenticalCalls: 2, maxIdenticalErrors: 2 });
    let step = 0;
    const guarded = wrapToolWithLoopGuard(
      'read_test',
      rawTool,
      guard,
      () => {
        step += 1;
        return step;
      },
      (event) => {
        events.push(event);
      },
    );

    const r1 = await guarded.execute!({ query: 'a' }, { toolCallId: '1', messages: [] });
    expect(r1).toEqual({ ok: false, error: 'Gagal memuat data' });
    expect(executions).toBe(1);

    const r2 = await guarded.execute!({ query: 'a' }, { toolCallId: '2', messages: [] });
    expect(r2).toMatchObject({ ok: false, loop_detected: true, action: 'warn' });
    expect(executions).toBe(1);
    expect(guard.shouldStop()).toBe(false);

    const r3 = await guarded.execute!({ query: 'b' }, { toolCallId: '3', messages: [] });
    expect(r3).toMatchObject({ ok: false, loop_detected: true, action: 'warn' });
    expect(executions).toBe(2);

    const r4 = await guarded.execute!({ query: 'c' }, { toolCallId: '4', messages: [] });
    expect(r4).toMatchObject({ ok: false, loop_detected: true, action: 'stop' });
    expect(guard.shouldStop()).toBe(true);

    expect(events).toEqual([
      { step_number: 2, tool_name: 'read_test', repeat_count: 2, action: 'warn' },
      { step_number: 3, tool_name: 'read_test', repeat_count: 2, action: 'warn' },
      { step_number: 4, tool_name: 'read_test', repeat_count: 3, action: 'stop' },
    ]);
  });

  test('does not let interleaved update_task_plan bypass identical call or error loop detection', async () => {
    const events: LoopDetectionEvent[] = [];
    const guard = createToolLoopGuard({ maxIdenticalCalls: 2, maxIdenticalErrors: 2 });
    let step = 0;
    const nextStep = () => {
      step += 1;
      return step;
    };
    const onLoopDetected = (event: LoopDetectionEvent) => {
      events.push(event);
    };

    const readTool = wrapToolWithLoopGuard(
      'read_products',
      tool({
        description: 'Read products',
        inputSchema: z.object({ limit: z.number() }),
        execute: async () => ({ ok: true, count: 1 }),
      }),
      guard,
      nextStep,
      onLoopDetected,
    );
    const planTool = wrapToolWithLoopGuard(
      'update_task_plan',
      tool({
        description: 'Update task plan',
        inputSchema: z.object({ status: z.string() }),
        execute: async () => ({ ok: true }),
      }),
      guard,
      nextStep,
      onLoopDetected,
    );
    expect(await readTool.execute!({ limit: 5 }, { toolCallId: 'r1', messages: [] })).toMatchObject({ ok: true });
    expect(await planTool.execute!({ status: 'in_progress' }, { toolCallId: 'p1', messages: [] })).toMatchObject({ ok: true });
    expect(await readTool.execute!({ limit: 5 }, { toolCallId: 'r2', messages: [] })).toMatchObject({
      ok: false,
      loop_detected: true,
      action: 'warn',
    });
    expect(guard.shouldStop()).toBe(false);
    expect(await planTool.execute!({ status: 'completed' }, { toolCallId: 'p2', messages: [] })).toMatchObject({ ok: true });
    expect(await readTool.execute!({ limit: 5 }, { toolCallId: 'r3', messages: [] })).toMatchObject({
      ok: false,
      loop_detected: true,
      action: 'stop',
    });
    expect(guard.shouldStop()).toBe(true);

    const dupPlanGuard = createToolLoopGuard({ maxIdenticalCalls: 2, maxIdenticalErrors: 2 });
    expect(dupPlanGuard.checkCall('update_task_plan', { status: 'pending' }, 1).action).toBe('allow');
    expect(dupPlanGuard.checkCall('read_products', { limit: 5 }, 2).action).toBe('allow');
    expect(dupPlanGuard.checkCall('update_task_plan', { status: 'pending' }, 3).action).toBe('warn');
    expect(dupPlanGuard.checkCall('update_task_plan', { status: 'pending' }, 4).action).toBe('stop');
    expect(dupPlanGuard.shouldStop()).toBe(true);

    const errGuard = createToolLoopGuard({ maxIdenticalCalls: 2, maxIdenticalErrors: 2 });
    const errEvents: LoopDetectionEvent[] = [];
    let errStep = 0;
    const errNextStep = () => {
      errStep += 1;
      return errStep;
    };
    const errPlanTool = wrapToolWithLoopGuard(
      'update_task_plan',
      tool({
        description: 'Update task plan',
        inputSchema: z.object({ status: z.string() }),
        execute: async () => ({ ok: true }),
      }),
      errGuard,
      errNextStep,
      (event) => {
        errEvents.push(event);
      },
    );
    const errFailingTool = wrapToolWithLoopGuard(
      'read_google_sheet',
      tool({
        description: 'Failing sheet read',
        inputSchema: z.object({ range: z.string() }),
        execute: async () => ({ ok: false, error: 'Koneksi Google belum aktif.' }),
      }),
      errGuard,
      errNextStep,
      (event) => {
        errEvents.push(event);
      },
    );

    expect(await errFailingTool.execute!({ range: 'A1:B2' }, { toolCallId: 'e1', messages: [] })).toMatchObject({ ok: false });
    expect(await errPlanTool.execute!({ status: 'in_progress' }, { toolCallId: 'ep1', messages: [] })).toMatchObject({ ok: true });
    expect(await errFailingTool.execute!({ range: 'A1:C3' }, { toolCallId: 'e2', messages: [] })).toMatchObject({
      ok: false,
      loop_detected: true,
      action: 'warn',
    });
    expect(errGuard.shouldStop()).toBe(false);
    expect(await errPlanTool.execute!({ status: 'blocked' }, { toolCallId: 'ep2', messages: [] })).toMatchObject({ ok: true });
    expect(await errFailingTool.execute!({ range: 'A1:D4' }, { toolCallId: 'e3', messages: [] })).toMatchObject({
      ok: false,
      loop_detected: true,
      action: 'stop',
    });
    expect(errGuard.shouldStop()).toBe(true);
    expect(events).toEqual([
      { step_number: 3, tool_name: 'read_products', repeat_count: 2, action: 'warn' },
      { step_number: 5, tool_name: 'read_products', repeat_count: 3, action: 'stop' },
    ]);
    expect(errEvents).toEqual([
      { step_number: 3, tool_name: 'read_google_sheet', repeat_count: 2, action: 'warn' },
      { step_number: 5, tool_name: 'read_google_sheet', repeat_count: 3, action: 'stop' },
    ]);
  });
});

describe('sanitizeReasoningText', () => {
  test('scrubs secrets per line while preserving newlines and collapsing 3+ blank lines', () => {
    const raw = [
      'Langkah 1: cek stok sk-1234567890abcdef\u202e',
      '',
      '',
      '',
      'Job execution failed.',
      'Langkah 2: panggil https://secret.example.com/api?token=xyz',
      'Langkah 3: Bearer eyJhbGciOiJIUzI1NiJ9.abcdefg12345',
    ].join('\r\n');

    expect(sanitizeReasoningText(raw)).toBe(
      'Langkah 1: cek stok [redacted]\n\nLangkah 2: panggil [url]\nLangkah 3: Bearer [redacted]',
    );
  });

  test('returns null for empty or fallback-only input and respects maxChars default 1000', () => {
    expect(sanitizeReasoningText('   \n\u202e\nJob execution failed.\n  ')).toBeNull();
    const longText = `${'a'.repeat(600)}\n${'b'.repeat(600)}`;
    const sanitized = sanitizeReasoningText(longText);
    expect(sanitized).not.toBeNull();
    expect(sanitized!.length).toBeLessThanOrEqual(1000);
    expect(sanitized!.endsWith('...')).toBe(true);
    expect(sanitized).toContain('\n');
  });
});
