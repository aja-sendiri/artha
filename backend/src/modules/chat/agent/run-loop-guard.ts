import type { ToolSet } from 'ai';
import { sanitizeJobError } from '../../../jobs/postgres-job-queue.js';

export type LoopAction = 'warn' | 'stop';

export interface LoopDetectionEvent {
  readonly step_number: number;
  readonly tool_name: string;
  readonly repeat_count: number;
  readonly action: LoopAction;
}

export interface LoopCheckResult {
  readonly action: 'allow' | LoopAction;
  readonly repeatCount: number;
  readonly feedback: string | null;
  readonly event: LoopDetectionEvent | null;
}

export interface ToolLoopGuardOptions {
  readonly maxIdenticalCalls?: number | undefined;
  readonly maxIdenticalErrors?: number | undefined;
}

export interface ToolLoopGuard {
  checkCall(toolName: string, args: unknown, stepNumber: number): LoopCheckResult;
  recordFailure(toolName: string, error: unknown, stepNumber: number): LoopCheckResult;
  recordSuccess(): void;
  shouldStop(): boolean;
}

const DEFAULT_MAX_IDENTICAL_CALLS = 2;
const DEFAULT_MAX_IDENTICAL_ERRORS = 2;

function toPositiveThreshold(value: number | undefined, fallback: number): number {
  if (value === undefined || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.max(1, Math.trunc(value));
}

function canonicalizeValue(value: unknown, seen: WeakSet<object>): unknown {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') {
    return value;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : String(value);
  }
  if (typeof value !== 'object') {
    return String(value);
  }
  if (seen.has(value)) {
    return '[circular]';
  }
  seen.add(value);
  if (Array.isArray(value)) {
    return value.map((item) => (item === undefined ? null : canonicalizeValue(item, seen)));
  }
  const sorted: Record<string, unknown> = {};
  const keys = Object.keys(value as Record<string, unknown>).sort();
  for (const key of keys) {
    const entry = (value as Record<string, unknown>)[key];
    if (entry !== undefined) {
      sorted[key] = canonicalizeValue(entry, seen);
    }
  }
  return sorted;
}

export function sortedJson(value: unknown): string {
  try {
    return JSON.stringify(canonicalizeValue(value, new WeakSet<object>())) ?? 'null';
  } catch {
    return '[unserializable]';
  }
}

export function buildToolCallFingerprint(toolName: string, args: unknown): string {
  return `${toolName}:${sortedJson(args)}`;
}

function normalizeErrorFingerprint(toolName: string, error: unknown): string {
  const scrubbed = sanitizeJobError(error, 200).toLowerCase();
  return `${toolName}:${scrubbed}`;
}

export function createToolLoopGuard(options: ToolLoopGuardOptions = {}): ToolLoopGuard {
  const maxIdenticalCalls = toPositiveThreshold(
    options.maxIdenticalCalls,
    DEFAULT_MAX_IDENTICAL_CALLS,
  );
  const maxIdenticalErrors = toPositiveThreshold(
    options.maxIdenticalErrors,
    DEFAULT_MAX_IDENTICAL_ERRORS,
  );

  let lastCallFingerprint: string | null = null;
  let consecutiveCallCount = 0;
  let lastErrorFingerprint: string | null = null;
  let consecutiveErrorCount = 0;
  let stopped = false;

  return {
    checkCall(toolName, args, stepNumber) {
      const fingerprint = buildToolCallFingerprint(toolName, args);
      if (fingerprint === lastCallFingerprint) {
        consecutiveCallCount += 1;
      } else {
        lastCallFingerprint = fingerprint;
        consecutiveCallCount = 1;
      }

      if (consecutiveCallCount < maxIdenticalCalls) {
        return { action: 'allow', repeatCount: consecutiveCallCount, feedback: null, event: null };
      }

      const safeStep = Number.isFinite(stepNumber) ? Math.max(1, Math.trunc(stepNumber)) : 1;
      if (consecutiveCallCount === maxIdenticalCalls) {
        return {
          action: 'warn',
          repeatCount: consecutiveCallCount,
          feedback:
            'Panggilan alat yang sama persis sudah dilakukan sebelumnya. Jangan mengulangi argumen yang sama; gunakan hasil sebelumnya, ubah pendekatan, atau susun jawaban akhir.',
          event: {
            step_number: safeStep,
            tool_name: toolName,
            repeat_count: consecutiveCallCount,
            action: 'warn',
          },
        };
      }

      stopped = true;
      return {
        action: 'stop',
        repeatCount: consecutiveCallCount,
        feedback:
          'Batas pengulangan panggilan alat tercapai. Hentikan pemanggilan berulang dan sampaikan hasil sementara kepada pengguna.',
        event: {
          step_number: safeStep,
          tool_name: toolName,
          repeat_count: consecutiveCallCount,
          action: 'stop',
        },
      };
    },

    recordFailure(toolName, error, stepNumber) {
      const fingerprint = normalizeErrorFingerprint(toolName, error);
      if (fingerprint === lastErrorFingerprint) {
        consecutiveErrorCount += 1;
      } else {
        lastErrorFingerprint = fingerprint;
        consecutiveErrorCount = 1;
      }

      if (consecutiveErrorCount < maxIdenticalErrors) {
        return { action: 'allow', repeatCount: consecutiveErrorCount, feedback: null, event: null };
      }

      const safeStep = Number.isFinite(stepNumber) ? Math.max(1, Math.trunc(stepNumber)) : 1;
      if (consecutiveErrorCount === maxIdenticalErrors) {
        return {
          action: 'warn',
          repeatCount: consecutiveErrorCount,
          feedback:
            'Kegagalan alat yang sama terulang. Ubah argumen atau strategi, atau sampaikan kendala kepada pengguna.',
          event: {
            step_number: safeStep,
            tool_name: toolName,
            repeat_count: consecutiveErrorCount,
            action: 'warn',
          },
        };
      }

      stopped = true;
      return {
        action: 'stop',
        repeatCount: consecutiveErrorCount,
        feedback:
          'Batas pengulangan kegagalan alat tercapai. Hentikan percobaan ulang dan laporkan kendala kepada pengguna.',
        event: {
          step_number: safeStep,
          tool_name: toolName,
          repeat_count: consecutiveErrorCount,
          action: 'stop',
        },
      };
    },

    recordSuccess() {
      lastErrorFingerprint = null;
      consecutiveErrorCount = 0;
    },

    shouldStop() {
      return stopped;
    },
  };
}

function extractFailureMessageFromResult(value: unknown): string | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null;
  }
  const record = value as Record<string, unknown>;
  if (record.ok !== false) {
    return null;
  }
  return typeof record.error === 'string' && record.error.trim() !== ''
    ? record.error
    : 'Tool execution returned ok=false';
}

export function wrapToolWithLoopGuard(
  toolName: string,
  originalTool: ToolSet[string],
  loopGuard: ToolLoopGuard,
  getCurrentStep: () => number,
  onLoopDetected?: ((event: LoopDetectionEvent) => void | Promise<void>) | undefined,
): ToolSet[string] {
  const executeFn = 'execute' in originalTool ? originalTool.execute : undefined;
  if (typeof executeFn !== 'function') {
    return originalTool;
  }

  return {
    ...originalTool,
    execute: async (input: unknown, options: unknown) => {
      const stepNumber = getCurrentStep();
      const check = loopGuard.checkCall(toolName, input, stepNumber);
      if (check.event !== null) {
        await onLoopDetected?.(check.event);
        return {
          ok: false,
          loop_detected: true,
          action: check.action,
          error: check.feedback ?? 'Panggilan alat berulang dihentikan.',
        };
      }

      try {
        const result: unknown = await (
          executeFn as (arg: unknown, opts: unknown) => Promise<unknown>
        )(input, options);
        const failureMessage = extractFailureMessageFromResult(result);
        if (failureMessage !== null) {
          const failureCheck = loopGuard.recordFailure(toolName, failureMessage, stepNumber);
          if (failureCheck.event !== null) {
            await onLoopDetected?.(failureCheck.event);
            if (typeof result === 'object' && result !== null && !Array.isArray(result)) {
              return {
                ...(result as Record<string, unknown>),
                loop_detected: true,
                action: failureCheck.action,
                loop_feedback: failureCheck.feedback,
              };
            }
          }
        } else {
          loopGuard.recordSuccess();
        }
        return result;
      } catch (error: unknown) {
        const failureCheck = loopGuard.recordFailure(toolName, error, stepNumber);
        if (failureCheck.event !== null) {
          await onLoopDetected?.(failureCheck.event);
        }
        throw error;
      }
    },
  } as ToolSet[string];
}
