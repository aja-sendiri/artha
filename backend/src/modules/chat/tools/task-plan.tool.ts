import { tool } from 'ai';
import { z } from 'zod';
import { sanitizeJobError } from '../../../jobs/postgres-job-queue.js';
import { stripControlAndBidiChars } from '../../skills/skills.request.js';

export const TASK_PLAN_STATUSES = ['pending', 'in_progress', 'completed', 'blocked'] as const;
export const taskPlanStatusSchema = z.enum(TASK_PLAN_STATUSES);

export type TaskPlanStatus = z.infer<typeof taskPlanStatusSchema>;

export interface TaskPlanItem {
  readonly id: string;
  readonly title: string;
  readonly status: TaskPlanStatus;
  readonly note?: string | null | undefined;
}

export interface TaskPlanSnapshot {
  readonly step_number: number;
  readonly summary: string | null;
  readonly items: TaskPlanItem[];
}

export const MAX_TASK_PLAN_ITEMS = 8;
export const MAX_TASK_PLAN_ID_CHARS = 40;
export const MAX_TASK_PLAN_TITLE_CHARS = 140;
export const MAX_TASK_PLAN_NOTE_CHARS = 240;
export const MAX_TASK_PLAN_SUMMARY_CHARS = 200;

export const updateTaskPlanInputSchema = z.object({
  summary: z.string().max(MAX_TASK_PLAN_SUMMARY_CHARS * 2).optional(),
  items: z
    .array(
      z.object({
        id: z.string().min(1).max(MAX_TASK_PLAN_ID_CHARS * 2),
        title: z.string().min(1).max(MAX_TASK_PLAN_TITLE_CHARS * 2),
        status: taskPlanStatusSchema,
        note: z.string().max(MAX_TASK_PLAN_NOTE_CHARS * 2).optional(),
      }),
    )
    .min(1)
    .max(MAX_TASK_PLAN_ITEMS),
});

export interface TaskPlanToolContext {
  readonly getCurrentStep?: (() => number) | undefined;
  readonly onPlanUpdated?: ((snapshot: TaskPlanSnapshot) => void | Promise<void>) | undefined;
}

function sanitizePlanId(raw: string): string | null {
  const cleaned = stripControlAndBidiChars(raw, false)
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^[-_]+|[-_]+$/g, '')
    .slice(0, MAX_TASK_PLAN_ID_CHARS);
  return cleaned !== '' ? cleaned : null;
}

function sanitizePlanText(raw: string, maxChars: number): string | null {
  const cleaned = stripControlAndBidiChars(raw, false).replace(/\s+/g, ' ').trim();
  if (cleaned === '') {
    return null;
  }
  const scrubbed = sanitizeJobError(cleaned, maxChars);
  return scrubbed === 'Job execution failed.' ? null : scrubbed;
}

const rawTaskPlanInputSchema = z.object({
  summary: z.string().nullable().optional(),
  items: z
    .array(
      z.object({
        id: z.string(),
        title: z.string(),
        status: taskPlanStatusSchema,
        note: z.string().nullable().optional(),
      }),
    )
    .min(1, 'Rencana kerja wajib berisi minimal 1 langkah.')
    .max(MAX_TASK_PLAN_ITEMS, `Rencana kerja maksimal berisi ${MAX_TASK_PLAN_ITEMS} langkah.`),
});

export function normalizeTaskPlanSnapshot(
  rawInput: unknown,
  stepNumber: number,
): { readonly ok: true; readonly snapshot: TaskPlanSnapshot } | { readonly ok: false; readonly error: string } {
  const parsed = rawTaskPlanInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return {
      ok: false,
      error: firstIssue !== undefined ? firstIssue.message : 'Parameter rencana kerja tidak valid.',
    };
  }

  const seenIds = new Set<string>();
  const items: TaskPlanItem[] = [];

  for (const rawItem of parsed.data.items) {
    const id = sanitizePlanId(rawItem.id);
    if (id === null) {
      return { ok: false, error: 'ID item rencana kerja tidak valid.' };
    }
    if (seenIds.has(id)) {
      return { ok: false, error: 'Setiap item rencana kerja harus memiliki ID yang unik.' };
    }
    seenIds.add(id);

    const title = sanitizePlanText(rawItem.title, MAX_TASK_PLAN_TITLE_CHARS);
    if (title === null) {
      return { ok: false, error: 'Judul item rencana kerja tidak boleh kosong.' };
    }

    const note =
      typeof rawItem.note === 'string'
        ? sanitizePlanText(rawItem.note, MAX_TASK_PLAN_NOTE_CHARS)
        : null;

    if (note !== null) {
      items.push({ id, title, status: rawItem.status, note });
    } else if (rawItem.note === null) {
      items.push({ id, title, status: rawItem.status, note: null });
    } else {
      items.push({ id, title, status: rawItem.status });
    }
  }

  const summary =
    typeof parsed.data.summary === 'string'
      ? sanitizePlanText(parsed.data.summary, MAX_TASK_PLAN_SUMMARY_CHARS)
      : null;

  const safeStep = Number.isFinite(stepNumber) ? Math.max(1, Math.trunc(stepNumber)) : 1;

  return {
    ok: true,
    snapshot: {
      step_number: safeStep,
      summary,
      items,
    },
  };
}

export function createUpdateTaskPlanTool(context: TaskPlanToolContext = {}) {
  return tool({
    description:
      'Menyimpan atau memperbarui daftar rencana kerja bertahap untuk permintaan multi-langkah (state-only, tanpa mengubah data bisnis). Gunakan judul singkat ramah pengguna tanpa ID mentah atau kode status teknis.',
    inputSchema: updateTaskPlanInputSchema,
    execute: async (input) => {
      const stepNumber = context.getCurrentStep?.() ?? 1;
      const normalized = normalizeTaskPlanSnapshot(input, stepNumber);
      if (!normalized.ok) {
        return { ok: false, error: normalized.error };
      }

      const { snapshot } = normalized;
      await context.onPlanUpdated?.(snapshot);

      const completed = snapshot.items.filter((item) => item.status === 'completed').length;
      return {
        ok: true,
        count: snapshot.items.length,
        completed,
        items: snapshot.items,
      };
    },
  });
}
