import { describe, expect, test } from 'bun:test';
import {
  createUpdateTaskPlanTool,
  normalizeTaskPlanSnapshot,
  type TaskPlanSnapshot,
} from '../../../src/modules/chat/tools/task-plan.tool.js';

describe('update_task_plan tool', () => {
  test('sanitizes ids, strips control/bidi chars, scrubs secrets, and emits snapshot without DB writes', async () => {
    const emitted: TaskPlanSnapshot[] = [];
    const planTool = createUpdateTaskPlanTool({
      getCurrentStep: () => 2,
      onPlanUpdated: (snapshot) => {
        emitted.push(snapshot);
      },
    });

    const execute = planTool.execute;
    expect(typeof execute).toBe('function');

    const result = await execute!(
      {
        summary: 'Rencana \u202ecep\u0007at https://internal.example.com?token=abc',
        items: [
          {
            id: '  Cek Stok! #1  ',
            title: 'Cek stok Kopi sk-1234567890abcdef',
            status: 'completed',
            note: 'Selesai memakai Bearer eyJhbGciOiJIUzI1NiJ9.abcdefg12345',
          },
          {
            id: 'cari_pemasok-2',
            title: 'Cari pemasok aktif\u200e',
            status: 'in_progress',
          },
        ],
      },
      { toolCallId: 'tc-plan-1', messages: [] },
    );

    expect(result).toEqual({
      ok: true,
      count: 2,
      completed: 1,
      items: [
        {
          id: 'cek-stok-1',
          title: 'Cek stok Kopi [redacted]',
          status: 'completed',
          note: 'Selesai memakai Bearer [redacted]',
        },
        {
          id: 'cari_pemasok-2',
          title: 'Cari pemasok aktif',
          status: 'in_progress',
        },
      ],
    });
    expect(emitted).toHaveLength(1);
    expect(emitted[0]).toEqual({
      step_number: 2,
      summary: 'Rencana cepat [url]',
      items: [
        {
          id: 'cek-stok-1',
          title: 'Cek stok Kopi [redacted]',
          status: 'completed',
          note: 'Selesai memakai Bearer [redacted]',
        },
        {
          id: 'cari_pemasok-2',
          title: 'Cari pemasok aktif',
          status: 'in_progress',
        },
      ],
    });
    expect('note' in (emitted[0]!.items[1] ?? {})).toBe(false);
  });

  test('supports progress updates and explicit null note handling', async () => {
    const emitted: TaskPlanSnapshot[] = [];
    const planTool = createUpdateTaskPlanTool({
      getCurrentStep: () => 1,
      onPlanUpdated: (snapshot) => {
        emitted.push(snapshot);
      },
    });

    const first = normalizeTaskPlanSnapshot(
      {
        summary: 'Job execution failed.',
        items: [{ id: 'step-1', title: 'Periksa stok', status: 'pending', note: 'Job execution failed.' }],
      },
      0,
    );
    expect(first.ok).toBe(true);
    if (first.ok) {
      expect(first.snapshot.step_number).toBe(1);
      expect(first.snapshot.summary).toBeNull();
      expect(first.snapshot.items[0]?.note).toBeUndefined();
    }

    const withNullNote = normalizeTaskPlanSnapshot(
      {
        items: [{ id: 'step-1', title: 'Periksa stok', status: 'blocked', note: null }],
      },
      3,
    );
    expect(withNullNote.ok).toBe(true);
    if (withNullNote.ok) {
      expect(withNullNote.snapshot.items[0]?.note).toBeNull();
    }

    const res = await planTool.execute!(
      {
        items: [
          { id: 'step-1', title: 'Periksa stok', status: 'completed' },
          { id: 'step-2', title: 'Ajukan draf PO', status: 'pending' },
        ],
      },
      { toolCallId: 'tc-plan-2', messages: [] },
    );
    expect(res).toMatchObject({ ok: true, count: 2, completed: 1 });
    expect(emitted).toHaveLength(1);
  });

  test('rejects invalid item lists, duplicate sanitized ids, empty titles, and invalid ids', async () => {
    const emitted: TaskPlanSnapshot[] = [];
    const planTool = createUpdateTaskPlanTool({
      onPlanUpdated: (snapshot) => {
        emitted.push(snapshot);
      },
    });

    expect(normalizeTaskPlanSnapshot({ items: [] }, 1).ok).toBe(false);
    expect(
      normalizeTaskPlanSnapshot(
        {
          items: Array.from({ length: 9 }, (_, idx) => ({
            id: `step-${idx + 1}`,
            title: `Langkah ${idx + 1}`,
            status: 'pending',
          })),
        },
        1,
      ).ok,
    ).toBe(false);

    expect(
      normalizeTaskPlanSnapshot(
        {
          items: [
            { id: 'Step 1', title: 'Pertama', status: 'pending' },
            { id: 'step-1', title: 'Duplikat', status: 'completed' },
          ],
        },
        1,
      ).ok,
    ).toBe(false);

    expect(
      normalizeTaskPlanSnapshot(
        { items: [{ id: '!!!', title: 'Valid', status: 'pending' }] },
        1,
      ).ok,
    ).toBe(false);

    expect(
      normalizeTaskPlanSnapshot(
        { items: [{ id: 'step-1', title: '\u202e   ', status: 'pending' }] },
        1,
      ).ok,
    ).toBe(false);

    const invalidRes = await planTool.execute!(
      {
        items: [
          { id: 'a', title: 'Satu', status: 'pending' },
          { id: 'a', title: 'Dua', status: 'pending' },
        ],
      },
      { toolCallId: 'tc-plan-bad', messages: [] },
    );
    expect(invalidRes.ok).toBe(false);
    expect(emitted).toHaveLength(0);
  });
});
