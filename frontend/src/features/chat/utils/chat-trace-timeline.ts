import type {
  ChatTraceStep,
  RunReasoningStep,
  TaskPlanSnapshot,
} from '@/features/chat/types/schema';

export const TASK_PLAN_TOOL_NAME = 'update_task_plan';

export interface TraceTimelineGroup {
  readonly stepNumber: number;
  readonly reasoning: readonly RunReasoningStep[];
  readonly steps: readonly ChatTraceStep[];
}

export interface TaskPlanProgress {
  readonly completed: number;
  readonly total: number;
  readonly hasUnfinished: boolean;
}

function normalizeStepNumber(value: number): number {
  return Number.isFinite(value) && value >= 0 ? Math.trunc(value) : 0;
}

export function getTaskPlanProgress(
  taskPlan: TaskPlanSnapshot | null | undefined,
): TaskPlanProgress {
  if (taskPlan === null || taskPlan === undefined || taskPlan.items.length === 0) {
    return {
      completed: 0,
      total: 0,
      hasUnfinished: false,
    };
  }
  let completed = 0;
  for (const item of taskPlan.items) {
    if (item.status === 'completed') {
      completed += 1;
    }
  }
  const total = taskPlan.items.length;
  return {
    completed,
    total,
    hasUnfinished: completed < total,
  };
}

export function buildChronologicalTraceGroups(
  steps: readonly ChatTraceStep[],
  reasoningSteps: readonly RunReasoningStep[],
): readonly TraceTimelineGroup[] {
  const buckets = new Map<
    number,
    {
      reasoning: RunReasoningStep[];
      steps: ChatTraceStep[];
    }
  >();

  const ensureBucket = (stepNumber: number) => {
    const existing = buckets.get(stepNumber);
    if (existing !== undefined) {
      return existing;
    }
    const created = { reasoning: [], steps: [] };
    buckets.set(stepNumber, created);
    return created;
  };

  for (const entry of reasoningSteps) {
    ensureBucket(normalizeStepNumber(entry.step_number)).reasoning.push(entry);
  }

  for (const step of steps) {
    ensureBucket(normalizeStepNumber(step.stepNumber)).steps.push(step);
  }

  return Array.from(buckets.keys())
    .sort((left, right) => left - right)
    .map((stepNumber) => {
      const bucket = buckets.get(stepNumber)!;
      return {
        stepNumber,
        reasoning: bucket.reasoning,
        steps: bucket.steps,
      };
    });
}

export function countOperationalToolSteps(
  steps: readonly ChatTraceStep[],
): number {
  let count = 0;
  for (const step of steps) {
    if (step.toolName !== TASK_PLAN_TOOL_NAME) {
      count += 1;
    }
  }
  return count;
}

export function formatTraceSummaryHint(
  steps: readonly ChatTraceStep[],
  taskPlan: TaskPlanSnapshot | null = null,
  reasoningSteps: readonly RunReasoningStep[] = [],
): string | null {
  const progress = getTaskPlanProgress(taskPlan);
  const operationalCount = countOperationalToolSteps(steps);
  const toolCount = progress.total > 0 ? operationalCount : steps.length;
  const parts: string[] = [];

  if (toolCount > 0) {
    parts.push(`${toolCount} alat`);
  }
  if (progress.total > 0) {
    parts.push(`${progress.completed}/${progress.total} sub-tugas`);
  } else if (reasoningSteps.length > 0) {
    parts.push(`${reasoningSteps.length} catatan`);
  }

  return parts.length > 0 ? `(${parts.join(', ')})` : null;
}
