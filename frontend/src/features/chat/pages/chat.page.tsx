import { useCallback, useMemo } from 'react';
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

export function ChatPage({ onDraftCreated }: ChatPageProps) {
  const isMobile = useIsMobile();
  const { user } = useAuth();
  const { activeWorkspaceId } = useWorkspace();
  const chat = useChat({
    userId: user?.id ?? null,
    activeWorkspaceId,
    onDraftCreated,
  });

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
