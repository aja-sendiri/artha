import { useCallback, useEffect, useRef, useState } from 'react';
import { isNotFoundPreferenceError } from '@/lib/preferences-api';
import { getConversationById } from '@/features/chat/api/getConversationById';
import type {
  AgentMode,
  ChatDraftStatusSnapshot,
  ChatMessageResource,
  ConversationDetailResource,
  ConversationResource,
} from '@/features/chat/types/schema';

export interface UseChatConversationDetailOptions {
  readonly activeWorkspaceId: string | null;
  readonly conversationId: string | null;
  readonly onLoadedRun?: (
    detail: ConversationDetailResource,
    signal: AbortSignal,
  ) => Promise<void> | void;
  readonly onLoadedConversation?: (conversation: ConversationResource) => void;
  readonly onModeResolved?: (mode: AgentMode) => void;
  readonly onNotFound?: (conversationId: string) => boolean;
}

export interface UseChatConversationDetailResult {
  readonly activeConversation: ConversationResource | null;
  readonly setActiveConversation: React.Dispatch<React.SetStateAction<ConversationResource | null>>;
  readonly messages: readonly ChatMessageResource[];
  readonly setMessages: React.Dispatch<React.SetStateAction<readonly ChatMessageResource[]>>;
  readonly draftStatuses: Readonly<Record<string, ChatDraftStatusSnapshot>> | undefined;
  readonly setDraftStatuses: React.Dispatch<
    React.SetStateAction<Readonly<Record<string, ChatDraftStatusSnapshot>> | undefined>
  >;
  readonly detailLoading: boolean;
  readonly detailError: string | null;
  readonly setDetailError: React.Dispatch<React.SetStateAction<string | null>>;
  readonly skipNextLoadFor: (id: string) => void;
  readonly abortLoad: () => void;
  readonly refreshConversation: (conversationId: string) => void;
  readonly retryLoad: () => void;
}

export function useChatConversationDetail({
  activeWorkspaceId,
  conversationId,
  onLoadedRun,
  onLoadedConversation,
  onModeResolved,
  onNotFound,
}: UseChatConversationDetailOptions): UseChatConversationDetailResult {
  const [activeConversation, setActiveConversation] =
    useState<ConversationResource | null>(null);
  const [messages, setMessages] = useState<readonly ChatMessageResource[]>([]);
  const [draftStatuses, setDraftStatuses] = useState<
    Readonly<Record<string, ChatDraftStatusSnapshot>> | undefined
  >(undefined);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const [prevWorkspaceId, setPrevWorkspaceId] = useState<string | null>(activeWorkspaceId);
  const [prevConversationId, setPrevConversationId] = useState<string | null>(conversationId);
  const abortRef = useRef<AbortController | null>(null);
  const skipNextLoadIdRef = useRef<string | null>(null);
  const activeConversationIdRef = useRef<string | null>(conversationId);

  const onLoadedRunRef = useRef(onLoadedRun);
  const onLoadedConversationRef = useRef(onLoadedConversation);
  const onModeResolvedRef = useRef(onModeResolved);
  const onNotFoundRef = useRef(onNotFound);

  useEffect(() => {
    activeConversationIdRef.current = conversationId;
  }, [conversationId]);

  useEffect(() => {
    onLoadedRunRef.current = onLoadedRun;
    onLoadedConversationRef.current = onLoadedConversation;
    onModeResolvedRef.current = onModeResolved;
    onNotFoundRef.current = onNotFound;
  }, [onLoadedConversation, onLoadedRun, onModeResolved, onNotFound]);

  const abortLoad = useCallback(() => {
    if (abortRef.current !== null) {
      abortRef.current.abort();
      abortRef.current = null;
    }
  }, []);

  const skipNextLoadFor = useCallback((id: string) => {
    skipNextLoadIdRef.current = id;
  }, []);

  if (prevWorkspaceId !== activeWorkspaceId) {
    setPrevWorkspaceId(activeWorkspaceId);
    setActiveConversation(null);
    setMessages([]);
    setDraftStatuses(undefined);
    setDetailError(null);
    setDetailLoading(activeWorkspaceId !== null && conversationId !== null);
  }

  if (prevConversationId !== conversationId) {
    setPrevConversationId(conversationId);
    if (conversationId === null) {
      setActiveConversation(null);
      setMessages([]);
      setDraftStatuses(undefined);
      setDetailError(null);
      setDetailLoading(false);
    } else if (activeConversation?.id !== conversationId) {
      setMessages([]);
      setDraftStatuses(undefined);
      setDetailLoading(true);
      setDetailError(null);
    }
  }

  useEffect(() => {
    if (conversationId === null || activeWorkspaceId === null) {
      return;
    }
    if (skipNextLoadIdRef.current === conversationId) {
      skipNextLoadIdRef.current = null;
      return;
    }

    abortLoad();
    const controller = new AbortController();
    abortRef.current = controller;
    setDetailLoading(true);
    setDetailError(null);

    const commitDetail = (detail: ConversationDetailResource) => {
      setActiveConversation(detail.conversation);
      setMessages(detail.messages);
      setDraftStatuses(detail.draft_statuses);
      onModeResolvedRef.current?.(detail.conversation.mode ?? 'manual');
      onLoadedConversationRef.current?.(detail.conversation);
      setDetailLoading(false);
    };

    void getConversationById({
      id: conversationId,
      limit: 100,
      workspaceId: activeWorkspaceId,
      signal: controller.signal,
    })
      .then((detail) => {
        if (controller.signal.aborted) {
          return;
        }
        const maybePromise = onLoadedRunRef.current?.(detail, controller.signal);
        if (maybePromise === undefined) {
          commitDetail(detail);
          return;
        }
        return maybePromise.then(() => {
          if (controller.signal.aborted) {
            return;
          }
          commitDetail(detail);
        });
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted || (err instanceof Error && err.name === 'AbortError')) {
          return;
        }
        setActiveConversation(null);
        setMessages([]);
        setDraftStatuses(undefined);
        if (isNotFoundPreferenceError(err) && onNotFoundRef.current?.(conversationId) === true) {
          setDetailError(null);
          setDetailLoading(false);
          return;
        }
        setDetailError(err instanceof Error ? err.message : 'Gagal memuat percakapan.');
        setDetailLoading(false);
      });

    return () => {
      controller.abort();
    };
  }, [abortLoad, activeWorkspaceId, conversationId, reloadTick]);

  const refreshConversation = useCallback(
    (targetId: string) => {
      if (activeWorkspaceId === null || activeConversationIdRef.current !== targetId) {
        return;
      }
      abortLoad();
      const controller = new AbortController();
      abortRef.current = controller;
      void getConversationById({
        id: targetId,
        limit: 100,
        workspaceId: activeWorkspaceId,
        signal: controller.signal,
      })
        .then((detail) => {
          if (controller.signal.aborted || activeConversationIdRef.current !== targetId) {
            return;
          }
          setActiveConversation(detail.conversation);
          setMessages(detail.messages);
          setDraftStatuses(detail.draft_statuses);
          onModeResolvedRef.current?.(detail.conversation.mode ?? 'manual');
          onLoadedConversationRef.current?.(detail.conversation);
        })
        .catch(() => undefined);
    },
    [abortLoad, activeWorkspaceId],
  );

  const retryLoad = useCallback(() => {
    setReloadTick((prev) => prev + 1);
  }, []);

  return {
    activeConversation,
    setActiveConversation,
    messages,
    setMessages,
    draftStatuses,
    setDraftStatuses,
    detailLoading,
    detailError,
    setDetailError,
    skipNextLoadFor,
    abortLoad,
    refreshConversation,
    retryLoad,
  };
}
