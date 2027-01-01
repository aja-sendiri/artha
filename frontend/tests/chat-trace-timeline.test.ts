import { describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ChatTracePanel } from '@/features/chat/components/chat-trace-panel';
import { ChatTraceTaskPlan } from '@/features/chat/components/chat-trace-task-plan';
import { ChatThread } from '@/features/chat/components/chat-thread';
import { TooltipProvider } from '@/components/ui/tooltip';
import { applyRunEventToTraceSteps } from '@/features/chat/hooks/chat-state';
import {
  conversationDetailResourceSchema,
  runDetailResourceSchema,
  taskPlanItemSchema,
  taskPlanSnapshotSchema,
  taskPlanStatusSchema,
  type ChatTraceStep,
  type RunReasoningStep,
  type TaskPlanSnapshot,
} from '@/features/chat/types/schema';
import { getToolStepLabel } from '@/features/chat/utils/chat-part-mapper';
import {
  buildChronologicalTraceGroups,
  formatTraceSummaryHint,
  getTaskPlanProgress,
} from '@/features/chat/utils/chat-trace-timeline';

const SAMPLE_TIME = '2027-01-01T12:00:00.000Z';

const samplePlan: TaskPlanSnapshot = {
  step_number: 2,
  summary: 'Menyiapkan evaluasi stok dan draf pesanan',
  items: [
    { id: 'cek-stok', title: 'Periksa stok kopi arabika', status: 'completed', note: 'Tersisa 2 kg' },
    { id: 'cek-kontak', title: 'Cari pemasok aktif', status: 'in_progress' },
    { id: 'cek-riwayat', title: 'Tinjau riwayat pesanan', status: 'pending', note: null },
    { id: 'buat-draf', title: 'Susun draf PO', status: 'blocked', note: 'Menunggu konfirmasi harga' },
  ],
};

function makeStep(
  id: string,
  toolName: string,
  stepNumber: number,
  status: ChatTraceStep['status'] = 'completed',
): ChatTraceStep {
  return {
    id,
    toolCallId: id,
    toolName,
    stepNumber,
    status,
    latencyMs: 120,
    errorMessage: null,
    resultSummary: null,
  };
}

describe('task plan schemas and tool labels', () => {
  test('validates task plan schemas and optional fields on conversation/run detail', () => {
    for (const status of ['pending', 'in_progress', 'completed', 'blocked'] as const) {
      expect(taskPlanStatusSchema.safeParse(status).success).toBe(true);
    }
    expect(taskPlanStatusSchema.safeParse('done').success).toBe(false);
    expect(taskPlanItemSchema.safeParse({ id: 'a', title: 'Cek', status: 'pending' }).success).toBe(true);
    expect(taskPlanSnapshotSchema.safeParse(samplePlan).success).toBe(true);
    expect(
      taskPlanSnapshotSchema.safeParse({ ...samplePlan, items: [] }).success,
    ).toBe(false);

    const run = {
      id: 'run-1',
      conversation_id: 'conv-1',
      trigger_message_id: null,
      assistant_message_id: null,
      status: 'completed' as const,
      steps_used: 3,
      input_tokens: 100,
      output_tokens: 50,
      error_message: null,
      started_at: SAMPLE_TIME,
      completed_at: SAMPLE_TIME,
      cancelled_at: null,
      created_at: SAMPLE_TIME,
      updated_at: SAMPLE_TIME,
    };

    const parsedRunDefault = runDetailResourceSchema.parse({ run, tool_calls: [] });
    expect(parsedRunDefault.task_plan).toBeNull();
    expect(parsedRunDefault.hit_max_steps).toBe(false);

    const parsedRunHydrated = runDetailResourceSchema.parse({
      run,
      tool_calls: [],
      task_plan: samplePlan,
      hit_max_steps: true,
    });
    expect(parsedRunHydrated.task_plan).toEqual(samplePlan);
    expect(parsedRunHydrated.hit_max_steps).toBe(true);

    const parsedConvDetail = conversationDetailResourceSchema.parse({
      conversation: {
        id: 'conv-1',
        title: 'Restok',
        status: 'active',
        created_at: SAMPLE_TIME,
        updated_at: SAMPLE_TIME,
      },
      messages: [],
      latest_run: run,
      latest_run_task_plan: samplePlan,
      latest_run_hit_max_steps: true,
    });
    expect(parsedConvDetail.latest_run_task_plan).toEqual(samplePlan);
    expect(parsedConvDetail.latest_run_hit_max_steps).toBe(true);
  });

  test('maps update_task_plan labels in Bahasa Indonesia', () => {
    expect(getToolStepLabel('update_task_plan', 'running')).toBe('Memperbarui rencana kerja');
    expect(getToolStepLabel('update_task_plan', 'completed')).toBe('Rencana kerja diperbarui');
    expect(getToolStepLabel('update_task_plan', 'failed')).toBe('Gagal memperbarui rencana kerja');
  });
});

describe('chat trace timeline helpers', () => {
  test('computes task plan progress accurately', () => {
    expect(getTaskPlanProgress(null)).toEqual({ completed: 0, total: 0, hasUnfinished: false });
    expect(getTaskPlanProgress(samplePlan)).toEqual({ completed: 1, total: 4, hasUnfinished: true });
    expect(
      getTaskPlanProgress({
        step_number: 3,
        summary: null,
        items: [{ id: 'done', title: 'Selesai', status: 'completed' }],
      }),
    ).toEqual({ completed: 1, total: 1, hasUnfinished: false });
  });

  test('groups reasoning and tool steps chronologically by step_number', () => {
    const steps: readonly ChatTraceStep[] = [
      makeStep('tc-2a', 'read_contacts', 2),
      makeStep('tc-1a', 'read_products', 1),
      makeStep('tc-1b', 'read_approvals_history', 1),
    ];
    const reasoning: readonly RunReasoningStep[] = [
      { step_number: 3, text: 'Menyusun ringkasan akhir.' },
      { step_number: 1, text: 'Langkah 1: cek stok.' },
      { step_number: 2, text: 'Langkah 2: cek pemasok.' },
    ];

    const groups = buildChronologicalTraceGroups(steps, reasoning);
    expect(groups.map((group) => group.stepNumber)).toEqual([1, 2, 3]);
    expect(groups[0]?.reasoning.map((entry) => entry.text)).toEqual(['Langkah 1: cek stok.']);
    expect(groups[0]?.steps.map((step) => step.toolCallId)).toEqual(['tc-1a', 'tc-1b']);
    expect(groups[1]?.reasoning.map((entry) => entry.text)).toEqual(['Langkah 2: cek pemasok.']);
    expect(groups[1]?.steps.map((step) => step.toolCallId)).toEqual(['tc-2a']);
    expect(groups[2]?.reasoning.map((entry) => entry.text)).toEqual(['Menyusun ringkasan akhir.']);
    expect(groups[2]?.steps).toEqual([]);
  });

  test('formats concise summary hints and excludes update_task_plan when plan exists', () => {
    const fourToolsPlusPlan = [
      makeStep('p1', 'update_task_plan', 1),
      makeStep('t1', 'read_products', 1),
      makeStep('t2', 'read_contacts', 2),
      makeStep('t3', 'read_approvals_history', 2),
      makeStep('t4', 'read_file_context', 3),
    ];
    const threeOfFourPlan: TaskPlanSnapshot = {
      step_number: 3,
      summary: null,
      items: [
        { id: '1', title: 'A', status: 'completed' },
        { id: '2', title: 'B', status: 'completed' },
        { id: '3', title: 'C', status: 'completed' },
        { id: '4', title: 'D', status: 'pending' },
      ],
    };

    expect(formatTraceSummaryHint(fourToolsPlusPlan, threeOfFourPlan)).toBe(
      '(4 alat, 3/4 sub-tugas)',
    );
    expect(
      formatTraceSummaryHint(
        fourToolsPlusPlan.slice(1),
        null,
        [
          { step_number: 1, text: 'Catatan 1' },
          { step_number: 2, text: 'Catatan 2' },
        ],
      ),
    ).toBe('(4 alat, 2 catatan)');
    expect(formatTraceSummaryHint([makeStep('p1', 'update_task_plan', 1)], threeOfFourPlan)).toBe(
      '(3/4 sub-tugas)',
    );
    expect(formatTraceSummaryHint([], null, [{ step_number: 1, text: 'Catatan' }])).toBe(
      '(1 catatan)',
    );
    expect(formatTraceSummaryHint([makeStep('p1', 'update_task_plan', 1, 'failed')], null)).toBe(
      '(1 alat)',
    );
    expect(formatTraceSummaryHint([], null, [])).toBeNull();
  });
});

describe('chat-state reducer for plan_updated and hit_max_steps', () => {
  test('parses valid plan_updated events, normalizes missing summary, and ignores malformed events', () => {
    const valid = applyRunEventToTraceSteps([], {
      seq: 1,
      event_type: 'plan_updated',
      payload: {
        step_number: samplePlan.step_number,
        summary: samplePlan.summary,
        items: samplePlan.items,
      },
      created_at: SAMPLE_TIME,
    });
    expect(valid.taskPlan).toEqual(samplePlan);
    expect(valid.hitMaxSteps).toBe(false);

    const missingSummary = applyRunEventToTraceSteps([], {
      seq: 2,
      event_type: 'plan_updated',
      payload: {
        step_number: 1,
        items: [{ id: 's1', title: 'Cek stok', status: 'in_progress' }],
      },
      created_at: SAMPLE_TIME,
    });
    expect(missingSummary.taskPlan).toEqual({
      step_number: 1,
      summary: null,
      items: [{ id: 's1', title: 'Cek stok', status: 'in_progress' }],
    });

    const malformed = applyRunEventToTraceSteps([], {
      seq: 3,
      event_type: 'plan_updated',
      payload: {
        step_number: 1,
        summary: 'Invalid',
        items: [{ id: 's1', title: 'Rusak', status: 'unknown_status' }],
      },
      created_at: SAMPLE_TIME,
    });
    expect(malformed.taskPlan).toBeNull();
  });

  test('tracks hit_max_steps on run_completed and never emits draft notifications for update_task_plan', () => {
    const hitLimit = applyRunEventToTraceSteps([], {
      seq: 4,
      event_type: 'run_completed',
      payload: { hit_max_steps: true },
      created_at: SAMPLE_TIME,
    });
    expect(hitLimit.statusOverride).toBe('completed');
    expect(hitLimit.hitMaxSteps).toBe(true);

    const normalDone = applyRunEventToTraceSteps([], {
      seq: 5,
      event_type: 'run_completed',
      payload: { hit_max_steps: false },
      created_at: SAMPLE_TIME,
    });
    expect(normalDone.hitMaxSteps).toBe(false);

    const planToolDone = applyRunEventToTraceSteps([], {
      seq: 6,
      event_type: 'tool_call_completed',
      payload: {
        tool_call_id: 'plan-1',
        tool_name: 'update_task_plan',
        step_number: 1,
        result_summary: { ok: true, count: 4, completed: 1 },
      },
      created_at: SAMPLE_TIME,
    });
    expect(planToolDone.draftIdCreated).toBeNull();
    expect(planToolDone.steps[0]?.toolName).toBe('update_task_plan');
  });
});

describe('ChatTraceTaskPlan and ChatTracePanel rendering', () => {
  test('renders task plan checklist with accessible Bahasa Indonesia statuses and reduced motion', () => {
    const runningHtml = renderToStaticMarkup(
      createElement(ChatTraceTaskPlan, { taskPlan: samplePlan, isRunning: true }),
    );
    expect(runningHtml).toContain('Rencana Kerja');
    expect(runningHtml).toContain('1/4 selesai');
    expect(runningHtml).toContain('Menyiapkan evaluasi stok dan draf pesanan');
    expect(runningHtml).toContain('Selesai');
    expect(runningHtml).toContain('Berjalan');
    expect(runningHtml).toContain('Menunggu');
    expect(runningHtml).toContain('Terhambat');
    expect(runningHtml).toContain('Menunggu konfirmasi harga');
    expect(runningHtml).toContain('animate-spin');
    expect(runningHtml).toContain('motion-reduce:animate-none');

    const stoppedHtml = renderToStaticMarkup(
      createElement(ChatTraceTaskPlan, { taskPlan: samplePlan, isRunning: false }),
    );
    expect(stoppedHtml).not.toContain('animate-spin');
  });

  test('renders chronological interleaving, multiline reasoning, hitMaxSteps banner, and auto-collapse', () => {
    const steps: readonly ChatTraceStep[] = [
      makeStep('tc-1', 'read_products', 1),
      makeStep('tc-2', 'read_contacts', 2),
      makeStep('tc-plan', 'update_task_plan', 1),
    ];
    const reasoningSteps: readonly RunReasoningStep[] = [
      { step_number: 1, text: '- Cek stok\n- Validasi minimum <aman>' },
      { step_number: 2, text: 'Menghubungkan data pemasok.' },
    ];

    const hitLimitHtml = renderToStaticMarkup(
      createElement(ChatTracePanel, {
        runStatus: 'completed',
        runId: 'run-hit',
        steps,
        reasoningSteps,
        taskPlan: samplePlan,
        hitMaxSteps: true,
      }),
    );

    expect(hitLimitHtml).toContain('data-state="open"');
    expect(hitLimitHtml).toContain('Batas langkah tercapai');
    expect(hitLimitHtml).toContain('Batas langkah tercapai sebelum seluruh rencana selesai.');
    expect(hitLimitHtml).toContain('(2 alat, 1/4 sub-tugas)');
    expect(hitLimitHtml).toContain('whitespace-pre-wrap break-words');
    expect(hitLimitHtml).toContain('- Cek stok\n- Validasi minimum &lt;aman&gt;');
    expect(hitLimitHtml).not.toContain('animate-spin');

    const idxReason1 = hitLimitHtml.indexOf('Validasi minimum');
    const idxTool1 = hitLimitHtml.indexOf('Daftar produk diperiksa');
    const idxReason2 = hitLimitHtml.indexOf('Menghubungkan data pemasok.');
    const idxTool2 = hitLimitHtml.indexOf('Data kontak diperiksa');
    expect(idxReason1).toBeGreaterThan(-1);
    expect(idxReason1).toBeLessThan(idxTool1);
    expect(idxTool1).toBeLessThan(idxReason2);
    expect(idxReason2).toBeLessThan(idxTool2);

    const collapsedHtml = renderToStaticMarkup(
      createElement(ChatTracePanel, {
        runStatus: 'completed',
        runId: 'run-ok',
        steps,
        reasoningSteps,
        taskPlan: samplePlan,
        hitMaxSteps: false,
      }),
    );
    expect(collapsedHtml).toContain('data-state="closed"');
    expect(collapsedHtml).toContain('2 langkah selesai');
    expect(collapsedHtml).toContain('(2 alat, 1/4 sub-tugas)');
  });

  test('renders ChatTracePanel in ChatThread when only taskPlan is present', () => {
    const html = renderToStaticMarkup(
      createElement(
        TooltipProvider,
        null,
        createElement(ChatThread, {
          workspaceId: 'ws-1',
          messages: [
            {
              id: 'm1',
              conversation_id: 'c1',
              role: 'assistant',
              content: 'Rencana sudah disiapkan.',
              parts: [{ type: 'text', text: 'Rencana sudah disiapkan.' }],
              context_files: [],
              created_at: SAMPLE_TIME,
            },
          ],
          loading: false,
          error: null,
          onRetry: () => {},
          onRetryStream: () => {},
          runStatus: 'completed',
          runId: 'run-plan-only',
          traceSteps: [],
          reasoningSteps: [],
          taskPlan: samplePlan,
          hitMaxSteps: true,
          latestDrafts: [],
          streamError: null,
          onDraftDecision: () => {},
        }),
      ),
    );
    expect(html).toContain('Rencana Kerja');
    expect(html).toContain('Batas langkah tercapai sebelum seluruh rencana selesai.');
    expect(html).toContain('(1/4 sub-tugas)');

    const planOnlyHtml = renderToStaticMarkup(
      createElement(ChatTracePanel, {
        runStatus: 'completed',
        runId: 'run-plan-only-ok',
        steps: [],
        reasoningSteps: [],
        taskPlan: samplePlan,
        hitMaxSteps: false,
      }),
    );
    expect(planOnlyHtml).toContain('Rencana kerja diperbarui');
    expect(planOnlyHtml).toContain('(1/4 sub-tugas)');
    expect(planOnlyHtml).not.toContain('1/4 sub-tugas selesai');

    const completedPlanOnlyHtml = renderToStaticMarkup(
      createElement(ChatTracePanel, {
        runStatus: 'completed',
        runId: 'run-plan-only-done',
        steps: [],
        reasoningSteps: [],
        taskPlan: {
          step_number: 2,
          summary: null,
          items: [{ id: 'done', title: 'Selesai semua', status: 'completed' }],
        },
        hitMaxSteps: false,
      }),
    );
    expect(completedPlanOnlyHtml).toContain('Rencana kerja selesai');
    expect(completedPlanOnlyHtml).toContain('(1/1 sub-tugas)');
  });
});
