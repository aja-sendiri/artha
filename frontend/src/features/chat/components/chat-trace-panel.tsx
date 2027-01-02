import {
  AlertCircleIcon,
  CheckCircle2Icon,
  ClockIcon,
  Loader2Icon,
  SquareIcon,
} from 'lucide-react';
import { CodeBlock, CodeBlockContent } from '@/components/ui/code-block';
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from '@/components/ui/trace';
import { ChatTraceReasoning } from '@/features/chat/components/chat-trace-reasoning';
import { ChatTraceTaskPlan } from '@/features/chat/components/chat-trace-task-plan';
import { useChatTraceExpansion } from '@/features/chat/hooks/useChatTraceExpansion';
import {
  isActiveRunStatus,
  isWaitingInputStatus,
  type AgentRunStatus,
  type ChatTraceStep,
  type RunReasoningStep,
  type TaskPlanSnapshot,
} from '@/features/chat/types/schema';
import { formatLatencyMs } from '@/features/chat/utils/chat-formatters';
import { getToolStepLabel } from '@/features/chat/utils/chat-part-mapper';
import {
  buildChronologicalTraceGroups,
  countOperationalToolSteps,
  formatTraceSummaryHint,
  getTaskPlanProgress,
} from '@/features/chat/utils/chat-trace-timeline';

export interface ChatTracePanelProps {
  readonly runStatus: AgentRunStatus | null;
  readonly runId?: string | null;
  readonly steps: readonly ChatTraceStep[];
  readonly reasoningSteps?: readonly RunReasoningStep[];
  readonly taskPlan?: TaskPlanSnapshot | null;
  readonly hitMaxSteps?: boolean;
  readonly wasQueued?: boolean;
}

function getSummaryTitle(
  runStatus: AgentRunStatus | null,
  steps: readonly ChatTraceStep[],
  reasoningSteps: readonly RunReasoningStep[],
  taskPlan: TaskPlanSnapshot | null,
  hitMaxSteps: boolean,
): string {
  if (runStatus === 'failed') {
    return 'Eksekusi agen gagal';
  }
  if (runStatus === 'cancelled') {
    return 'Eksekusi dihentikan';
  }
  if (runStatus === 'waiting_input') {
    return 'Menunggu jawaban Anda';
  }
  const activeStep = [...steps].reverse().find((step) => step.status === 'running');
  if (activeStep !== undefined) {
    return getToolStepLabel(activeStep.toolName, 'running');
  }
  if (runStatus === 'queued') {
    return 'Menunggu antrean agen';
  }
  if (runStatus === 'running') {
    return 'Memproses permintaan';
  }
  if (hitMaxSteps) {
    return 'Batas langkah tercapai';
  }
  const operationalCount = countOperationalToolSteps(steps);
  if (operationalCount > 0) {
    return operationalCount === 1
      ? '1 langkah selesai'
      : `${operationalCount} langkah selesai`;
  }
  const progress = getTaskPlanProgress(taskPlan);
  if (progress.total > 0) {
    return progress.hasUnfinished
      ? 'Rencana kerja diperbarui'
      : 'Rencana kerja selesai';
  }
  if (reasoningSteps.length > 0) {
    return 'Catatan agen selesai';
  }
  const count = steps.length;
  return count === 1 ? '1 langkah selesai' : `${count} langkah selesai`;
}

function StepIcon({
  status,
  runCancelled,
}: {
  readonly status: ChatTraceStep['status'];
  readonly runCancelled: boolean;
}) {
  if (status === 'running') {
    if (runCancelled) {
      return <SquareIcon className="size-3 text-muted-foreground" aria-hidden="true" />;
    }
    return <Loader2Icon className="size-3.5 animate-spin text-primary motion-reduce:animate-none" />;
  }
  if (status === 'failed') {
    return <AlertCircleIcon className="size-3.5 text-destructive" />;
  }
  return <CheckCircle2Icon className="size-3.5 text-primary" />;
}

function formatSafeStepSummary(summary: Record<string, unknown> | null): string | null {
  if (summary === null) {
    return null;
  }
  if (typeof summary.message === 'string' && summary.message.trim() !== '') {
    return summary.message.trim();
  }
  if (typeof summary.count === 'number' && Number.isFinite(summary.count)) {
    return `${summary.count} data ditemukan`;
  }
  if (typeof summary.error === 'string' && summary.error.trim() !== '') {
    return summary.error.trim();
  }
  return null;
}

function TraceStepItem({
  step,
  runCancelled,
}: {
  readonly step: ChatTraceStep;
  readonly runCancelled: boolean;
}) {
  const durationLabel = formatLatencyMs(step.latencyMs);
  const stepStatus =
    step.status === 'running'
      ? 'running'
      : step.status === 'failed'
        ? 'error'
        : undefined;
  const errorText =
    step.errorMessage !== null && step.errorMessage.trim() !== ''
      ? step.errorMessage.trim()
      : null;
  const summaryText = errorText === null ? formatSafeStepSummary(step.resultSummary) : null;
  const line = (
    <TraceLine status={stepStatus} className="text-xs">
      <TraceIcon>
        <StepIcon status={step.status} runCancelled={runCancelled} />
      </TraceIcon>
      <TraceTitle>{getToolStepLabel(step.toolName, step.status)}</TraceTitle>
      {durationLabel !== null ? (
        <TraceDescription className="text-xs">{durationLabel}</TraceDescription>
      ) : null}
    </TraceLine>
  );

  if (errorText === null && summaryText === null) {
    return line;
  }

  return (
    <TraceCollapsible defaultOpen={errorText !== null}>
      <TraceCollapsibleTrigger className="min-h-11 py-0.5 text-xs sm:min-h-7">
        {line}
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent className="mt-1 mb-0.5 pl-3 text-xs">
        {errorText !== null ? (
          <CodeBlock variant="destructive" size="sm">
            <CodeBlockContent wrap className="text-xs">
              {errorText}
            </CodeBlockContent>
          </CodeBlock>
        ) : (
          <p className="text-xs leading-relaxed break-words text-muted-foreground">
            {summaryText}
          </p>
        )}
      </TraceCollapsibleContent>
    </TraceCollapsible>
  );
}

export function ChatCancelledDivider() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex w-full items-center gap-3 py-1 text-xs text-muted-foreground"
    >
      <span className="h-px flex-1 bg-border" aria-hidden="true" />
      <span className="shrink-0">Anda menghentikan respons ini</span>
      <span className="h-px flex-1 bg-border" aria-hidden="true" />
    </div>
  );
}

export function ChatTracePanel({
  runStatus,
  runId = null,
  steps,
  reasoningSteps = [],
  taskPlan = null,
  hitMaxSteps = false,
  wasQueued = false,
}: ChatTracePanelProps) {
  const isRunning = isActiveRunStatus(runStatus);
  const isWaitingInput = isWaitingInputStatus(runStatus);
  const isCancelled = runStatus === 'cancelled';
  const hasTaskPlan = taskPlan !== null && taskPlan.items.length > 0;
  const { isOpen, setUserExpanded } = useChatTraceExpansion(
    isRunning,
    isCancelled,
    runId,
    hitMaxSteps,
  );

  if (
    !isRunning &&
    !isWaitingInput &&
    !isCancelled &&
    !hitMaxSteps &&
    !hasTaskPlan &&
    steps.length === 0 &&
    reasoningSteps.length === 0
  ) {
    return null;
  }

  const summaryTitle = getSummaryTitle(
    runStatus,
    steps,
    reasoningSteps,
    taskPlan,
    hitMaxSteps,
  );
  const summaryHint = formatTraceSummaryHint(steps, taskPlan, reasoningSteps);
  const timelineGroups = buildChronologicalTraceGroups(steps, reasoningSteps);
  const showWarningTone = isWaitingInput || (hitMaxSteps && !isRunning && runStatus !== 'failed' && !isCancelled);
  const lineStatus = isRunning
    ? 'running'
    : runStatus === 'failed'
      ? 'error'
      : undefined;

  return (
    <Trace className="w-full" aria-live="polite">
      <TraceCollapsible open={isOpen} onOpenChange={setUserExpanded}>
        <TraceCollapsibleTrigger className="min-h-11 py-1 md:min-h-7">
          <TraceLine status={lineStatus}>
            <TraceIcon>
              {isRunning ? (
                <Loader2Icon className="size-3.5 animate-spin text-primary motion-reduce:animate-none" />
              ) : showWarningTone ? (
                <ClockIcon
                  className="size-3.5 text-warning"
                  aria-hidden="true"
                />
              ) : runStatus === 'failed' ? (
                <AlertCircleIcon className="size-3.5 text-destructive" />
              ) : isCancelled ? (
                <SquareIcon className="size-3 text-muted-foreground" aria-hidden="true" />
              ) : (
                <CheckCircle2Icon className="size-3.5 text-primary" />
              )}
            </TraceIcon>
            <TraceTitle
              className={
                showWarningTone ? 'text-warning-soft-foreground' : undefined
              }
            >
              {summaryTitle}
            </TraceTitle>
            {summaryHint !== null ? (
              <TraceDescription>{summaryHint}</TraceDescription>
            ) : null}
          </TraceLine>
        </TraceCollapsibleTrigger>
        <TraceCollapsibleContent>
          <div className="flex flex-col gap-2 py-1">
            {hasTaskPlan ? (
              <ChatTraceTaskPlan taskPlan={taskPlan} isRunning={isRunning} />
            ) : null}
            {hitMaxSteps ? (
              <div
                role="status"
                aria-live="polite"
                className="flex items-start gap-2 rounded-md border border-border bg-muted/50 px-2.5 py-1.5 text-xs text-warning-soft-foreground"
              >
                <AlertCircleIcon
                  className="mt-0.5 size-3.5 shrink-0 text-warning"
                  aria-hidden="true"
                />
                <p className="min-w-0 leading-relaxed">
                  Batas langkah tercapai sebelum seluruh rencana selesai.
                </p>
              </div>
            ) : null}
            {timelineGroups.length === 0 ? (
              hasTaskPlan || hitMaxSteps ? null : isCancelled ? (
                <TraceLine className="text-xs text-muted-foreground">
                  <TraceIcon>
                    <SquareIcon className="size-3 text-muted-foreground" aria-hidden="true" />
                  </TraceIcon>
                  <TraceTitle className="text-xs">
                    {wasQueued
                      ? 'Dihentikan saat menunggu antrean agen'
                      : 'Dihentikan saat menyiapkan konteks operasional'}
                  </TraceTitle>
                </TraceLine>
              ) : (
                <ChatTraceReasoning entries={[]} isActive={isRunning} />
              )
            ) : (
              timelineGroups.map((group) => (
                <div
                  key={`step-group-${group.stepNumber}`}
                  className="flex flex-col gap-1.5"
                >
                  {group.reasoning.length > 0 ? (
                    <ChatTraceReasoning
                      entries={group.reasoning}
                      isActive={isRunning && group.steps.length === 0}
                      defaultOpen
                    />
                  ) : null}
                  {group.steps.map((step) => (
                    <TraceStepItem
                      key={step.id}
                      step={step}
                      runCancelled={isCancelled}
                    />
                  ))}
                </div>
              ))
            )}
          </div>
        </TraceCollapsibleContent>
      </TraceCollapsible>
    </Trace>
  );
}
