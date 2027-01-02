import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { approvalStatusSchema } from '@/features/approvals/types/schema';
import { uploadContextFile } from '@/features/chat/api/uploadContextFile';
import {
  type AgentMode,
  type ConversationResource,
} from '@/features/chat/types/schema';
import { extractDraftSummaries } from '@/features/chat/utils/chat-part-mapper';
import { buildComposerTextStorageKey } from '@/features/chat/utils/chat-preferences-storage';
import {
  readRailOpenPreference,
  writeRailOpenPreference,
} from '@/features/chat/hooks/chat-state';
import { useChatAskUser } from '@/features/chat/hooks/useChatAskUser';
import { useChatComposer } from '@/features/chat/hooks/useChatComposer';
import { useChatConversationDetail } from '@/features/chat/hooks/useChatConversationDetail';
import { useChatConversations } from '@/features/chat/hooks/useChatConversations';
import { useChatDraftResolution } from '@/features/chat/hooks/useChatDraftResolution';
import { useChatLastConversationSync } from '@/features/chat/hooks/useChatLastConversationSync';
import { useChatRewind } from '@/features/chat/hooks/useChatRewind';
import { useChatSend } from '@/features/chat/hooks/useChatSend';
import { useChatStream } from '@/features/chat/hooks/useChatStream';
import { useChatUrlState } from '@/features/chat/hooks/useChatUrlState';
import type { UseChatOptions, UseChatResult } from '@/features/chat/hooks/useChat.types';

export type { UseChatOptions, UseChatResult };

export function useChat({
  userId = null,
  activeWorkspaceId,
  onDraftCreated,
}: UseChatOptions): UseChatResult {
  const urlState = useChatUrlState();
  const conversationsState = useChatConversations(activeWorkspaceId);
  const {
    isRestoring: isRestoringLastConversation,
    persistLastConversation,
    markManualNavigation,
    handleConversationNotFound,
  } = useChatLastConversationSync({
    userId,
    activeWorkspaceId,
    urlConversationId: urlState.conversationId,
    hasConversationParam: urlState.paramState.hasConversationParam,
    isInvalidConversationParam: urlState.paramState.isInvalidConversationParam,
    replaceConversationId: urlState.replaceConversationId,
    clearConversationId: urlState.clearConversationId,
  });

  const [mode, setMode] = useState<AgentMode>('manual');
  const [isRailOpen, setIsRailOpen] = useState<boolean>(() => readRailOpenPreference());
  const [isHistorySheetOpen, setHistorySheetOpen] = useState(false);
  const [prevWorkspaceId, setPrevWorkspaceId] = useState<string | null>(activeWorkspaceId);

  const refreshConversationRef = useRef<(id: string) => void>(() => undefined);
  const conversationsRef = useRef(conversationsState.conversations);
  const setActiveConversationRef = useRef<
    React.Dispatch<React.SetStateAction<ConversationResource | null>>
  >(() => undefined);

  const { upsertItem, updateTitle } = conversationsState;

  useEffect(() => {
    conversationsRef.current = conversationsState.conversations;
  }, [conversationsState.conversations]);

  const handleRunFinished = useCallback(
    (conversationId: string) => {
      onDraftCreated?.();
      refreshConversationRef.current(conversationId);
    },
    [onDraftCreated],
  );

  const handleConversationUpdated = useCallback(
    (conversationId: string, title: string) => {
      setActiveConversationRef.current((prev) =>
        prev?.id === conversationId ? { ...prev, title } : prev,
      );
      updateTitle(conversationId, title);
    },
    [updateTitle],
  );

  const stream = useChatStream({
    activeWorkspaceId,
    onRunFinished: handleRunFinished,
    onDraftCreated,
    onConversationUpdated: handleConversationUpdated,
  });
  const { hydrateRunSnapshot, loadRunSnapshot, resetStream, startStream } = stream;

  const detail = useChatConversationDetail({
    activeWorkspaceId,
    conversationId: urlState.conversationId,
    onLoadedConversation: upsertItem,
    onModeResolved: setMode,
    onNotFound: handleConversationNotFound,
    onLoadedRun: (loadedDetail, signal) => {
      if (loadedDetail.latest_run === null) {
        resetStream();
        return;
      }
      if (loadedDetail.latest_run_tool_calls !== undefined) {
        hydrateRunSnapshot(
          loadedDetail.latest_run,
          loadedDetail.latest_run_tool_calls,
          loadedDetail.latest_run_reasoning_steps ?? [],
          loadedDetail.latest_run_task_plan ?? null,
          loadedDetail.latest_run_hit_max_steps ?? false,
        );
        return;
      }
      return loadRunSnapshot(loadedDetail.latest_run, signal);
    },
  });

  useEffect(() => {
    refreshConversationRef.current = detail.refreshConversation;
    setActiveConversationRef.current = detail.setActiveConversation;
  }, [detail.refreshConversation, detail.setActiveConversation]);

  if (prevWorkspaceId !== activeWorkspaceId) {
    setPrevWorkspaceId(activeWorkspaceId);
    setMode('manual');
  }

  const urlStateForSend = useMemo(
    () => ({
      ...urlState,
      selectConversationId: (nextId: string) => {
        markManualNavigation();
        persistLastConversation(nextId);
        urlState.selectConversationId(nextId);
      },
    }),
    [markManualNavigation, persistLastConversation, urlState],
  );

  const sendMessageToConversation = useChatSend({
    activeWorkspaceId,
    mode,
    conversationsState,
    detail,
    urlState: urlStateForSend,
    resetStream,
    startStream,
  });

  const handleUploadFile = useCallback(
    async (file: File) => {
      if (activeWorkspaceId === null) {
        throw new Error('Workspace aktif belum tersedia.');
      }
      return uploadContextFile({ file, workspaceId: activeWorkspaceId, scope: 'chat' });
    },
    [activeWorkspaceId],
  );

  const composer = useChatComposer({
    storageKey: buildComposerTextStorageKey(userId, activeWorkspaceId),
    isStreaming: stream.isStreaming,
    onSendMessage: sendMessageToConversation,
    onUploadFile: handleUploadFile,
  });
  const { clearConversationId, conversationId: urlConversationId } = urlState;
  const { abortLoad } = detail;

  const lastWorkspaceRef = useRef<string | null>(activeWorkspaceId);
  useEffect(() => {
    const previousWorkspaceId = lastWorkspaceRef.current;
    if (previousWorkspaceId === activeWorkspaceId) {
      return;
    }
    lastWorkspaceRef.current = activeWorkspaceId;
    if (previousWorkspaceId === null) {
      return;
    }
    abortLoad();
    resetStream();
    if (urlConversationId !== null) {
      clearConversationId(true);
    }
  }, [
    abortLoad,
    activeWorkspaceId,
    clearConversationId,
    resetStream,
    urlConversationId,
  ]);

  const lastConversationIdRef = useRef<string | null>(urlConversationId);
  useEffect(() => {
    const previousConversationId = lastConversationIdRef.current;
    lastConversationIdRef.current = urlConversationId;
    if (previousConversationId !== null && previousConversationId !== urlConversationId) {
      resetStream();
    }
  }, [resetStream, urlConversationId]);

  const toggleRail = useCallback(() => {
    setIsRailOpen((prev) => {
      const next = !prev;
      writeRailOpenPreference(next);
      return next;
    });
  }, []);

  const selectConversation = useCallback(
    (conversationId: string) => {
      setHistorySheetOpen(false);
      markManualNavigation();
      persistLastConversation(conversationId);
      if (conversationId !== urlState.conversationId) {
        resetStream();
      }
      urlState.selectConversationId(conversationId);
    },
    [markManualNavigation, persistLastConversation, resetStream, urlState],
  );

  const startNewConversation = useCallback(() => {
    markManualNavigation();
    persistLastConversation(null);
    abortLoad();
    resetStream();
    setHistorySheetOpen(false);
    detail.setActiveConversation(null);
    detail.setMessages([]);
    detail.setDraftStatuses(undefined);
    detail.setDetailError(null);
    clearConversationId(false);
  }, [
    abortLoad,
    clearConversationId,
    detail,
    markManualNavigation,
    persistLastConversation,
    resetStream,
  ]);

  const answerAskUser = useCallback(
    async (answer: string) => {
      const trimmed = answer.trim();
      if (trimmed === '' || stream.isStreaming) {
        return;
      }
      const key =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `ask-${Date.now()}`;
      await sendMessageToConversation(trimmed, key, []);
    },
    [sendMessageToConversation, stream.isStreaming],
  );

  const lastUserMessage = useMemo(() => {
    for (let index = detail.messages.length - 1; index >= 0; index -= 1) {
      const message = detail.messages[index];
      if (message?.role === 'user' && message.content.trim() !== '') {
        return message;
      }
    }
    return null;
  }, [detail.messages]);

  const retryLastPrompt = useCallback(async () => {
    if (lastUserMessage === null || stream.isStreaming) {
      return;
    }
    const key =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `retry-${Date.now()}`;
    await sendMessageToConversation(
      lastUserMessage.content,
      key,
      lastUserMessage.context_files ?? [],
    ).catch(() => undefined);
  }, [lastUserMessage, sendMessageToConversation, stream.isStreaming]);

  const latestDrafts = useMemo(
    () =>
      extractDraftSummaries(stream.traceSteps, detail.draftStatuses, {
        isActiveRun: stream.isStreaming,
      }),
    [detail.draftStatuses, stream.isStreaming, stream.traceSteps],
  );

  const askUserState = useChatAskUser({
    activeWorkspaceId,
    conversationId: urlState.conversationId,
    activeRunId: stream.activeRunId,
    runStatus: stream.runStatus,
    isStreaming: stream.isStreaming,
    liveAskUser: stream.liveAskUser,
    activeStreamConversationId: stream.activeStreamConversationId,
    messages: detail.messages,
    onSendAnswer: answerAskUser,
    onRunStatusOverride: stream.setRunStatusOverride,
    onClearLiveAskUser: stream.clearLiveAskUser,
  });

  const {
    renameItem: renameConversationItem,
    pinItem: pinConversationItem,
    deleteItem: deleteConversationItem,
  } = conversationsState;
  const renameConversation = useCallback(
    async (conversationId: string, title: string) => {
      const updated = await renameConversationItem(conversationId, title);
      if (updated === null) {
        return;
      }
      setActiveConversationRef.current((prev) =>
        prev?.id === conversationId
          ? { ...prev, title: updated.title, updated_at: updated.updated_at }
          : prev,
      );
    },
    [renameConversationItem],
  );

  const pinConversation = useCallback(
    async (conversationId: string, pinned: boolean) => {
      const updated = await pinConversationItem(conversationId, pinned);
      if (updated === null) {
        return;
      }
      setActiveConversationRef.current((prev) =>
        prev?.id === conversationId
          ? { ...prev, pinned_at: updated.pinned_at ?? null, updated_at: updated.updated_at }
          : prev,
      );
    },
    [pinConversationItem],
  );

  const deleteConversation = useCallback(
    async (conversationId: string) => {
      const deleted = await deleteConversationItem(conversationId);
      if (deleted && conversationId === urlConversationId) {
        startNewConversation();
      }
    },
    [deleteConversationItem, startNewConversation, urlConversationId],
  );

  const { setDraftStatuses } = detail;
  const updateDraftStatus = useCallback(
    (draftId: string, nextStatus: string, executionError?: string | null) => {
      const trimmedId = draftId.trim();
      const parsedStatus = approvalStatusSchema.safeParse(nextStatus);
      if (trimmedId === '' || !parsedStatus.success) {
        return;
      }
      const status = parsedStatus.data;
      setDraftStatuses((prev) => {
        const current = prev?.[trimmedId];
        const nextError =
          status === 'failed'
            ? executionError !== undefined
              ? executionError
              : (current?.execution_error ?? null)
            : null;
        if (current?.status === status && (current.execution_error ?? null) === nextError) {
          return prev;
        }
        return {
          ...prev,
          [trimmedId]: {
            status,
            execution_error: nextError,
          },
        };
      });
    },
    [setDraftStatuses],
  );

  useChatDraftResolution({
    activeWorkspaceId,
    conversationId: urlState.conversationId,
    drafts: latestDrafts,
    onResolved: updateDraftStatus,
  });

  const notifyDraftDecision = useCallback(() => {
    onDraftCreated?.();
  }, [onDraftCreated]);

  const rewind = useChatRewind({
    activeWorkspaceId,
    composer,
    detail,
    resetStream,
    onRewound: notifyDraftDecision,
  });

  return {
    activeWorkspaceId,
    conversationsState,
    activeConversation: detail.activeConversation,
    activeConversationId: urlState.conversationId,
    messages: detail.messages,
    detailLoading: detail.detailLoading || isRestoringLastConversation,
    detailError: detail.detailError,
    invalidConversationParam: urlState.paramState.isInvalidConversationParam,
    mode,
    setMode,
    runStatus: stream.runStatus,
    activeRunId: stream.activeRunId,
    hasRunStarted: stream.hasRunStarted,
    traceSteps: stream.traceSteps,
    reasoningSteps: stream.reasoningSteps,
    taskPlan: stream.taskPlan,
    hitMaxSteps: stream.hitMaxSteps,
    streamingText: stream.streamingText,
    latestDrafts,
    activeAskUser: askUserState.activeAskUser,
    activeAskUserKey: askUserState.activeAskUserKey,
    isStreaming: stream.isStreaming,
    isCancelling: stream.isCancelling,
    runError: stream.runError,
    streamError: stream.streamError,
    composer,
    isRailOpen,
    toggleRail,
    isHistorySheetOpen,
    setHistorySheetOpen,
    selectConversation,
    startNewConversation,
    renameConversation,
    pinConversation,
    deleteConversation,
    updateDraftStatus,
    answerAskUser,
    dismissAskUser: askUserState.dismissAskUser,
    skipAskUser: askUserState.skipAskUser,
    retryLoadConversation: detail.retryLoad,
    retryStream: stream.retryStream,
    retryLastPrompt:
      lastUserMessage !== null && !stream.isStreaming ? retryLastPrompt : undefined,
    stopRun: stream.stopRun,
    notifyDraftDecision,
    rewind,
  };
}
