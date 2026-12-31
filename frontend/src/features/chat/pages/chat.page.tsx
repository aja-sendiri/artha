import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { ConfirmActionDialog } from '@/components/custom/confirm-action-dialog';
import { useAuth } from '@/context/auth-context';
import { useWorkspace } from '@/features/workspaces';
import { useIsMobile } from '@/hooks/use-mobile';
import { useSetHeaderBreadcrumb } from '@/layouts/header-breadcrumb-context';
import { ChatShell } from '@/features/chat/components/chat-shell';
import { ChatShellMobile } from '@/features/chat/components/chat-shell-mobile';
import { useChat } from '@/features/chat/hooks/useChat';
import { resolveFullChatTitle } from '@/features/chat/utils/chat-formatters';

export interface ChatPageProps {
  readonly onDraftCreated?: () => void;
}

function readPrefillPrompt(state: unknown): string | null {
  if (typeof state !== 'object' || state === null || !('prefillPrompt' in state)) {
    return null;
  }
  const value = state.prefillPrompt;
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed.slice(0, 1000);
}

export function ChatPage({ onDraftCreated }: ChatPageProps) {
  const isMobile = useIsMobile();
  const location = useLocation();
  const navigate = useNavigate();
  const appliedPrefillRef = useRef<string | null>(null);
  const { user } = useAuth();
  const { activeWorkspaceId } = useWorkspace();
  const chat = useChat({
    userId: user?.id ?? null,
    activeWorkspaceId,
    onDraftCreated,
  });
  const setComposerValue = chat.composer.setValue;

  useEffect(() => {
    const prefill = readPrefillPrompt(location.state);
    if (prefill === null || appliedPrefillRef.current === prefill) {
      return;
    }
    appliedPrefillRef.current = prefill;
    setComposerValue([{ type: 'text', text: prefill }]);
    navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
  }, [location.pathname, location.search, location.state, navigate, setComposerValue]);

  const activeConversationId = chat.activeConversation?.id ?? null;
  const handleRename = useCallback(
    async (nextTitle: string) => {
      if (activeConversationId === null) {
        return;
      }
      await chat.renameConversation(activeConversationId, nextTitle);
    },
    [activeConversationId, chat],
  );

  const breadcrumbDetail = useMemo(
    () =>
      chat.activeConversation !== null
        ? {
            parentTo: '/chat',
            label: resolveFullChatTitle(chat.activeConversation, chat.messages),
            onRename: handleRename,
          }
        : null,
    [chat.activeConversation, chat.messages, handleRename],
  );
  useSetHeaderBreadcrumb(breadcrumbDetail);

  return (
    <>
      {isMobile ? <ChatShellMobile chat={chat} /> : <ChatShell chat={chat} />}
      <ConfirmActionDialog
        open={chat.rewind.target !== null}
        onOpenChange={(open) => {
          if (!open) chat.rewind.setTarget(null);
        }}
        title="Putar balik percakapan?"
        description="Pesan ini dan semua yang ada setelahnya akan dihapus permanen, lalu teksnya kembali ke kotak chat. Draf yang masih menunggu persetujuan ikut dibatalkan. Draf yang sudah disetujui atau dijalankan tidak berubah."
        confirmLabel="Putar balik"
        variant="destructive"
        onConfirm={() => void chat.rewind.confirm()}
      />
    </>
  );
}
