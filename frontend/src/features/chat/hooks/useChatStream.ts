import { useCallback, useEffect, useRef, useState } from 'react';
import { cancelRun } from '@/features/chat/api/cancelRun';
import { getRunById } from '@/features/chat/api/getRunById';
import { streamRunEvents } from '@/features/chat/api/streamRunEvents';
import {
  isActiveRunStatus,
  type AgentRunResource,
  type AgentRunStatus,
  type AskUserPayload,
  type ChatTraceStep,
  type RunReasoningStep,
  type TaskPlanSnapshot,
  type ToolCallResource,
} from '@/features/chat/types/schema';
import { mapToolCallToTraceStep } from '@/features/chat/utils/chat-part-mapper';
import { applyRunEventToTraceSteps, upsertReasoningStep } from '@/features/chat/hooks/chat-state';

const RUN_STARTED_EVENTS = new Set([
  'run_started',
  'run_waiting_input',
  'step_completed',
  'plan_updated',
  'tool_call_started',
  'tool_call_completed',
  'tool_call_failed',
]);

function readFailedRunError(run: AgentRunResource): string | null {
  return run.status === 'failed' && run.error_message !== null && run.error_message.trim() !== ''
    ? run.error_message.trim()
    : null;
}

function readEventError(payload: Record<string, unknown>): string | null {
  return typeof payload.error === 'string' && payload.error.trim() !== ''
    ? payload.error.trim()
    : null;
}

export interface UseChatStreamOptions {
  readonly activeWorkspaceId: string | null;
  readonly onRunFinished?: (conversationId: string, status: AgentRunStatus) => void;
  readonly onDraftCreated?: () => void;
  readonly onConversationUpdated?: (conversationId: string, title: string) => void;
}

export interface UseChatStreamResult {
  readonly activeRun: AgentRunResource | null;
  readonly activeRunId: string | null;
  readonly activeStreamConversationId: string | null;
  readonly runStatus: AgentRunStatus | null;
  readonly hasRunStarted: boolean;
  readonly traceSteps: readonly ChatTraceStep[];
  readonly reasoningSteps: readonly RunReasoningStep[];
  readonly taskPlan: TaskPlanSnapshot | null;
  readonly hitMaxSteps: boolean;
  readonly streamingText: string;
  readonly liveAskUser: AskUserPayload | null;
  readonly isStreaming: boolean;
  readonly isCancelling: boolean;
  readonly runError: string | null;
  readonly streamError: string | null;
  readonly startStream: (runId: string, conversationId: string, initialStatus?: AgentRunStatus, afterSeq?: number) => void;
  readonly retryStream: () => void;
  readonly hydrateRunSnapshot: (
    run: AgentRunResource,
    toolCalls: readonly ToolCallResource[],
    reasoningSteps: readonly RunReasoningStep[],
    taskPlan?: TaskPlanSnapshot | null,
    hitMaxSteps?: boolean,
  ) => void;
  readonly loadRunSnapshot: (run: AgentRunResource, signal?: AbortSignal) => Promise<void>;
  readonly stopRun: () => Promise<void>;
  readonly resetStream: () => void;
  readonly clearLiveAskUser: () => void;
  readonly setRunStatusOverride: (status: AgentRunStatus) => void;
}

export function useChatStream({
  activeWorkspaceId,
  onRunFinished,
  onDraftCreated,
  onConversationUpdated,
}: UseChatStreamOptions): UseChatStreamResult {
  const [activeRun, setActiveRun] = useState<AgentRunResource | null>(null);
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [activeStreamConversationId, setActiveStreamConversationId] = useState<string | null>(null);
  const [runStatus, setRunStatus] = useState<AgentRunStatus | null>(null);
  const [hasRunStarted, setHasRunStarted] = useState(false);
  const [traceSteps, setTraceSteps] = useState<readonly ChatTraceStep[]>([]);
  const [reasoningSteps, setReasoningSteps] = useState<readonly RunReasoningStep[]>([]);
  const [taskPlan, setTaskPlan] = useState<TaskPlanSnapshot | null>(null);
  const [hitMaxSteps, setHitMaxSteps] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [liveAskUser, setLiveAskUser] = useState<AskUserPayload | null>(null);
  const [isCancelling, setIsCancelling] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const [streamError, setStreamError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const activeRunIdRef = useRef<string | null>(null);
  const activeConversationIdRef = useRef<string | null>(null);
  const pendingCancelRef = useRef(false);
  const lastSeqRef = useRef<number>(0);
  const traceStepsRef = useRef<readonly ChatTraceStep[]>([]);
  const reasoningStepsRef = useRef<readonly RunReasoningStep[]>([]);
  const draftNotifiedIdsRef = useRef<Set<string>>(new Set());
  const onRunFinishedRef = useRef(onRunFinished);
  const onDraftCreatedRef = useRef(onDraftCreated);
  const onConversationUpdatedRef = useRef(onConversationUpdated);

  useEffect(() => { onRunFinishedRef.current = onRunFinished; }, [onRunFinished]);
  useEffect(() => { onDraftCreatedRef.current = onDraftCreated; }, [onDraftCreated]);
  useEffect(() => { onConversationUpdatedRef.current = onConversationUpdated; }, [onConversationUpdated]);

  const abortActiveStream = useCallback(() => {
    if (abortRef.current !== null) {
      abortRef.current.abort();
      abortRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      abortActiveStream();
    };
  }, [abortActiveStream]);

  const resetStream = useCallback(() => {
    abortActiveStream();
    activeRunIdRef.current = null;
    activeConversationIdRef.current = null;
    pendingCancelRef.current = false;
    lastSeqRef.current = 0;
    draftNotifiedIdsRef.current.clear();
    setActiveRun(null);
    setActiveRunId(null);
    setActiveStreamConversationId(null);
    setRunStatus(null);
    setHasRunStarted(false);
    setLiveAskUser(null);
    traceStepsRef.current = [];
    setTraceSteps((prev) => (prev.length === 0 ? prev : []));
    reasoningStepsRef.current = [];
    setReasoningSteps((prev) => (prev.length === 0 ? prev : []));
    setTaskPlan(null);
    setHitMaxSteps(false);
    setStreamingText('');
    setIsCancelling(false);
    setRunError(null);
    setStreamError(null);
  }, [abortActiveStream]);

  const startStream = useCallback(
    (
      runId: string,
      conversationId: string,
      initialStatus: AgentRunStatus = 'queued',
      afterSeq = 0,
    ) => {
      abortActiveStream();
      activeRunIdRef.current = runId;
      activeConversationIdRef.current = conversationId;
      if (pendingCancelRef.current) {
        pendingCancelRef.current = false;
        setActiveRunId(runId);
        setActiveStreamConversationId(conversationId);
        setRunStatus('cancelled');
        setStreamingText('');
        setLiveAskUser(null);
        setIsCancelling(true);
        void cancelRun({ runId, workspaceId: activeWorkspaceId })
          .then((updated) => {
            if (activeRunIdRef.current !== runId) return;
            setActiveRun(updated);
            setRunStatus(updated.status);
            setHasRunStarted(updated.started_at !== null);
            onRunFinishedRef.current?.(updated.conversation_id, updated.status);
          })
          .catch((err: unknown) => {
            if (activeRunIdRef.current !== runId) return;
            setStreamError(
              err instanceof Error ? err.message : 'Gagal membatalkan respons agen.',
            );
          })
          .finally(() => {
            if (activeRunIdRef.current === runId) {
              setIsCancelling(false);
            }
          });
        return;
      }
      const controller = new AbortController();
      abortRef.current = controller;
      setActiveRunId(runId);
      setActiveStreamConversationId(conversationId);
      lastSeqRef.current = afterSeq;
      setRunStatus(initialStatus);
      setHasRunStarted(initialStatus === 'running');
      setStreamError(null);
      if (afterSeq === 0) {
        setActiveRun(null);
        traceStepsRef.current = [];
        setTraceSteps([]);
        reasoningStepsRef.current = [];
        setReasoningSteps([]);
        setTaskPlan(null);
        setHitMaxSteps(false);
        setRunError(null);
        setStreamingText('');
        setLiveAskUser(null);
      }

      void streamRunEvents({
        runId,
        afterSeq,
        workspaceId: activeWorkspaceId,
        signal: controller.signal,
        callbacks: {
          onEvent: (event) => {
            if (activeRunIdRef.current !== runId) {
              return;
            }
            lastSeqRef.current = Math.max(lastSeqRef.current, event.seq);
            const reduced = applyRunEventToTraceSteps(traceStepsRef.current, event);
            traceStepsRef.current = reduced.steps;
            setTraceSteps(reduced.steps);
            if (reduced.reasoningStep !== null) {
              const nextReasoning = upsertReasoningStep(
                reasoningStepsRef.current,
                reduced.reasoningStep,
              );
              reasoningStepsRef.current = nextReasoning;
              setReasoningSteps(nextReasoning);
            }
            if (reduced.taskPlan !== null) {
              setTaskPlan(reduced.taskPlan);
            }
            if (reduced.hitMaxSteps) {
              setHitMaxSteps(true);
            }
            if (event.event_type === 'text_delta' && typeof event.payload.delta === 'string' && event.payload.delta !== '') {
              setHasRunStarted(true);
              setStreamingText((prev) => prev + event.payload.delta);
            }
            if (RUN_STARTED_EVENTS.has(event.event_type)) {
              setHasRunStarted(true);
            }
            if (reduced.statusOverride !== null) {
              setRunStatus(reduced.statusOverride);
            }
            if (event.event_type === 'run_failed') {
              setRunError(readEventError(event.payload));
            }
            if (reduced.askUserRequested !== null) {
              setLiveAskUser(reduced.askUserRequested);
            }
            if (reduced.conversationUpdatedTitle !== null) {
              onConversationUpdatedRef.current?.(conversationId, reduced.conversationUpdatedTitle);
            }
            if (reduced.draftIdCreated !== null && !draftNotifiedIdsRef.current.has(reduced.draftIdCreated)) {
              draftNotifiedIdsRef.current.add(reduced.draftIdCreated);
              onDraftCreatedRef.current?.();
            }
          },
          onDone: (status, lastSeq) => {
            if (activeRunIdRef.current !== runId) {
              return;
            }
            lastSeqRef.current = Math.max(lastSeqRef.current, lastSeq);
            setRunStatus(status);
            setStreamingText('');
            setIsCancelling(false);
            abortRef.current = null;
            onRunFinishedRef.current?.(conversationId, status);
          },
          onError: (error) => {
            if (activeRunIdRef.current !== runId) {
              return;
            }
            setStreamError(error.message);
            setIsCancelling(false);
            abortRef.current = null;
          },
        },
      });
    },
    [abortActiveStream, activeWorkspaceId],
  );

  const retryStream = useCallback(() => {
    const runId = activeRunIdRef.current;
    const conversationId = activeConversationIdRef.current;
    if (runId === null || conversationId === null) {
      return;
    }
    startStream(runId, conversationId, 'running', lastSeqRef.current);
  }, [startStream]);

  const applyHydratedRun = useCallback(
    (
      run: AgentRunResource,
      toolCalls: readonly ToolCallResource[],
      incomingReasoning: readonly RunReasoningStep[],
      incomingTaskPlan: TaskPlanSnapshot | null = null,
      incomingHitMaxSteps = false,
    ) => {
      activeRunIdRef.current = run.id;
      activeConversationIdRef.current = run.conversation_id;
      setActiveRun(run);
      setActiveRunId(run.id);
      setActiveStreamConversationId(run.conversation_id);
      setRunStatus(run.status);
      setHasRunStarted(run.started_at !== null);
      setRunError(readFailedRunError(run));
      setStreamError(null);
      lastSeqRef.current = 0;
      draftNotifiedIdsRef.current.clear();
      setLiveAskUser(null);
      setStreamingText('');
      setIsCancelling(false);

      const mappedSteps = toolCalls.map(mapToolCallToTraceStep);
      traceStepsRef.current = mappedSteps;
      setTraceSteps(mappedSteps);

      const restoredReasoning = incomingReasoning.reduce<readonly RunReasoningStep[]>(
        (acc, entry) => upsertReasoningStep(acc, entry),
        [],
      );
      reasoningStepsRef.current = restoredReasoning;
      setReasoningSteps(restoredReasoning);
      setTaskPlan(incomingTaskPlan);
      setHitMaxSteps(incomingHitMaxSteps);
    },
    [],
  );

  const hydrateRunSnapshot = useCallback(
    (
      run: AgentRunResource,
      toolCalls: readonly ToolCallResource[],
      incomingReasoning: readonly RunReasoningStep[],
      incomingTaskPlan: TaskPlanSnapshot | null = null,
      incomingHitMaxSteps = false,
    ) => {
      abortActiveStream();
      applyHydratedRun(run, toolCalls, incomingReasoning, incomingTaskPlan, incomingHitMaxSteps);
      if (isActiveRunStatus(run.status)) {
        startStream(run.id, run.conversation_id, run.status, lastSeqRef.current);
      }
    },
    [abortActiveStream, applyHydratedRun, startStream],
  );

  const loadRunSnapshot = useCallback(
    async (run: AgentRunResource, signal?: AbortSignal) => {
      abortActiveStream();
      activeRunIdRef.current = run.id;
      activeConversationIdRef.current = run.conversation_id;
      setActiveRun(run);
      setActiveRunId(run.id);
      setActiveStreamConversationId(run.conversation_id);
      setRunStatus(run.status);
      setHasRunStarted(run.started_at !== null);
      setRunError(readFailedRunError(run));
      setStreamError(null);
      lastSeqRef.current = 0;
      draftNotifiedIdsRef.current.clear();
      setLiveAskUser(null);
      traceStepsRef.current = [];
      setTraceSteps([]);
      reasoningStepsRef.current = [];
      setReasoningSteps([]);
      setTaskPlan(null);
      setHitMaxSteps(false);
      setStreamingText('');
      setIsCancelling(false);

      try {
        const detail = await getRunById({
          runId: run.id,
          workspaceId: activeWorkspaceId,
          signal,
        });
        if (signal?.aborted || activeRunIdRef.current !== run.id) {
          return;
        }
        applyHydratedRun(
          detail.run,
          detail.tool_calls,
          detail.reasoning_steps ?? [],
          detail.task_plan ?? null,
          detail.hit_max_steps ?? false,
        );

        if (isActiveRunStatus(detail.run.status)) {
          startStream(detail.run.id, detail.run.conversation_id, detail.run.status, lastSeqRef.current);
        }
      } catch (err: unknown) {
        if (signal?.aborted || activeRunIdRef.current !== run.id) {
          return;
        }
        if (err instanceof Error && err.name === 'AbortError') {
          return;
        }
        if (isActiveRunStatus(run.status)) {
          startStream(run.id, run.conversation_id, run.status, lastSeqRef.current);
        }
      }
    },
    [abortActiveStream, activeWorkspaceId, applyHydratedRun, startStream],
  );

  const stopRun = useCallback(async () => {
    const runId = activeRunIdRef.current;
    if (runId === null) {
      pendingCancelRef.current = true;
      abortActiveStream();
      setStreamError(null);
      return;
    }
    if (isCancelling) {
      return;
    }
    pendingCancelRef.current = false;
    abortActiveStream();
    setIsCancelling(true);
    setStreamError(null);
    setRunStatus('cancelled');
    setStreamingText('');
    setLiveAskUser(null);
    setRunError(null);
    try {
      const updated = await cancelRun({
        runId,
        workspaceId: activeWorkspaceId,
      });
      if (activeRunIdRef.current !== runId) {
        return;
      }
      setActiveRun(updated);
      setRunStatus(updated.status);
      setHasRunStarted(updated.started_at !== null);
      onRunFinishedRef.current?.(updated.conversation_id, updated.status);
    } catch (err: unknown) {
      if (activeRunIdRef.current !== runId) {
        return;
      }
      const message =
        err instanceof Error ? err.message : 'Gagal membatalkan respons agen.';
      setStreamError(message);
    } finally {
      if (activeRunIdRef.current === runId) {
        setIsCancelling(false);
      }
    }
  }, [abortActiveStream, activeWorkspaceId, isCancelling]);

  const clearLiveAskUser = useCallback(() => {
    setLiveAskUser(null);
  }, []);

  const setRunStatusOverride = useCallback((status: AgentRunStatus) => {
    setRunStatus(status);
    setActiveRun((prev) => (prev !== null ? { ...prev, status } : null));
  }, []);

  return {
    activeRun,
    activeRunId,
    activeStreamConversationId,
    runStatus,
    hasRunStarted,
    traceSteps,
    reasoningSteps,
    taskPlan,
    hitMaxSteps,
    streamingText,
    liveAskUser,
    isStreaming: isActiveRunStatus(runStatus),
    isCancelling,
    runError,
    streamError,
    startStream,
    retryStream,
    hydrateRunSnapshot,
    loadRunSnapshot,
    stopRun,
    resetStream,
    clearLiveAskUser,
    setRunStatusOverride,
  };
}
