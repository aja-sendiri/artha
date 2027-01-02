import { z } from 'zod';
import { sanitizeJobError } from '../../jobs/postgres-job-queue.js';
import type { AgentRunEventRecord } from './agent/agent.dto.js';
import { sanitizeReasoningText } from './agent/run-orchestrator.helpers.js';
import type {
  RunReasoningStep,
  TaskPlanItem,
  TaskPlanSnapshot,
} from './chat.dto.js';

const REASONING_MAX_CHARS = 1000;
const CONTROL_AND_BIDI_PATTERN =
  /[\u0000-\u001F\u007F-\u009F\u061C\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;
const TASK_PLAN_ID_PATTERN = /^[a-z0-9_-]{1,40}$/;

const TASK_PLAN_STATUSES = [
  'pending',
  'in_progress',
  'completed',
  'blocked',
] as const;

const taskPlanItemSchema = z.object({
  id: z.string().regex(TASK_PLAN_ID_PATTERN),
  title: z.string().min(1).max(140),
  status: z.enum(TASK_PLAN_STATUSES),
  note: z.string().max(240).nullable().optional(),
});

const taskPlanPayloadSchema = z.object({
  step_number: z.number().int().positive(),
  summary: z.string().max(200).nullable(),
  items: z.array(taskPlanItemSchema).min(1).max(8),
});

function cleanTaskPlanText(raw: string, maxChars: number): string | null {
  const withoutControls = raw
    .replace(/\r?\n/g, ' ')
    .replace(CONTROL_AND_BIDI_PATTERN, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (withoutControls === '') {
    return null;
  }
  const scrubbed = sanitizeJobError(withoutControls, maxChars);
  return scrubbed === 'Job execution failed.' ? null : scrubbed;
}

function parseTaskPlanPayload(
  payload: Record<string, unknown>,
): TaskPlanSnapshot | null {
  const parsed = taskPlanPayloadSchema.safeParse(payload);
  if (!parsed.success) {
    return null;
  }

  const summary =
    parsed.data.summary === null
      ? null
      : cleanTaskPlanText(parsed.data.summary, 200);

  const seenIds = new Set<string>();
  const items: TaskPlanItem[] = [];
  for (const rawItem of parsed.data.items) {
    if (seenIds.has(rawItem.id)) {
      return null;
    }
    seenIds.add(rawItem.id);

    const title = cleanTaskPlanText(rawItem.title, 140);
    if (title === null) {
      return null;
    }

    if (rawItem.note === undefined) {
      items.push({ id: rawItem.id, title, status: rawItem.status });
      continue;
    }

    const note =
      rawItem.note === null ? null : cleanTaskPlanText(rawItem.note, 240);
    items.push({ id: rawItem.id, title, status: rawItem.status, note });
  }

  return {
    step_number: parsed.data.step_number,
    summary,
    items,
  };
}

export function extractReasoningStepsFromEvents(
  events: readonly AgentRunEventRecord[],
): RunReasoningStep[] {
  const byStep = new Map<number, string>();
  for (const event of events) {
    if (event.event_type !== 'step_completed') {
      continue;
    }
    const rawStep = event.payload.step_number;
    const rawReasoning = event.payload.reasoning;
    if (
      typeof rawStep !== 'number' ||
      !Number.isInteger(rawStep) ||
      rawStep < 1 ||
      typeof rawReasoning !== 'string'
    ) {
      continue;
    }
    const sanitized = sanitizeReasoningText(rawReasoning, REASONING_MAX_CHARS);
    if (sanitized !== null) {
      byStep.set(rawStep, sanitized);
    }
  }
  return Array.from(byStep.entries())
    .sort(([a], [b]) => a - b)
    .map(([step_number, text]) => ({ step_number, text }));
}

export function extractTaskPlanFromEvents(
  events: readonly AgentRunEventRecord[],
): TaskPlanSnapshot | null {
  let latest: TaskPlanSnapshot | null = null;
  let latestSeq = -Infinity;

  for (const event of events) {
    if (event.event_type !== 'plan_updated') {
      continue;
    }
    const snapshot = parseTaskPlanPayload(event.payload);
    if (snapshot !== null && event.seq >= latestSeq) {
      latest = snapshot;
      latestSeq = event.seq;
    }
  }

  return latest;
}

export function extractHitMaxStepsFromEvents(
  events: readonly AgentRunEventRecord[],
): boolean {
  let latestSeq = -Infinity;
  let hitMaxSteps = false;

  for (const event of events) {
    if (event.event_type !== 'run_completed') {
      continue;
    }
    if (event.seq >= latestSeq) {
      latestSeq = event.seq;
      hitMaxSteps = event.payload.hit_max_steps === true;
    }
  }

  return hitMaxSteps;
}
