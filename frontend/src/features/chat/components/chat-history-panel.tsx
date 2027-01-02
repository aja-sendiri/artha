import { useCallback, useState } from 'react';
import { SearchIcon, SquarePenIcon, XIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '@/components/ui/input-group';
import {
  ChatDeleteConversationDialog,
  ChatRenameConversationDialog,
} from '@/features/chat/components/chat-history-dialogs';
import { ChatHistoryItem } from '@/features/chat/components/chat-history-item';
import {
  ChatErrorAlert,
  ChatHistoryEmpty,
  ChatHistorySkeleton,
} from '@/features/chat/components/chat-states';
import { useChatHistorySearch } from '@/features/chat/hooks/useChatHistorySearch';
import type { ConversationResource } from '@/features/chat/types/schema';
import { groupConversationsByDate } from '@/features/chat/utils/chat-formatters';

export interface ChatHistoryPanelProps {
  readonly conversations: readonly ConversationResource[];
  readonly activeConversationId: string | null;
  readonly searchQuery: string;
  readonly onSearchChange: (value: string) => void;
  readonly loading: boolean;
  readonly error: string | null;
  readonly onRetry: () => void;
  readonly onSelectConversation: (conversationId: string) => void;
  readonly onNewConversation: () => void;
  readonly onPinConversation?: (
    conversationId: string,
    pinned: boolean,
  ) => Promise<ConversationResource | null | void> | void;
  readonly onRenameConversation?: (
    conversationId: string,
    title: string,
  ) => Promise<ConversationResource | null | void>;
  readonly onDeleteConversation?: (
    conversationId: string,
  ) => Promise<boolean | void>;
}

export function ChatHistoryPanel({
  conversations,
  activeConversationId,
  searchQuery,
  onSearchChange,
  loading,
  error,
  onRetry,
  onSelectConversation,
  onNewConversation,
  onPinConversation,
  onRenameConversation,
  onDeleteConversation,
}: ChatHistoryPanelProps) {
  const [pinningIds, setPinningIds] = useState<ReadonlySet<string>>(() => new Set());
  const [renameTarget, setRenameTarget] = useState<ConversationResource | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ConversationResource | null>(null);

  const {
    draftQuery,
    setDraftQuery,
    hasInputValue,
    handleSearchSubmit,
    handleClearSearch,
  } = useChatHistorySearch({
    searchQuery,
    onSearchChange,
  });

  const handleTogglePin = useCallback(
    async (conversationId: string, pinned: boolean) => {
      if (onPinConversation === undefined) {
        return;
      }
      setPinningIds((prev) => {
        if (prev.has(conversationId)) {
          return prev;
        }
        const next = new Set(prev);
        next.add(conversationId);
        return next;
      });
      try {
        await onPinConversation(conversationId, pinned);
      } finally {
        setPinningIds((prev) => {
          if (!prev.has(conversationId)) {
            return prev;
          }
          const next = new Set(prev);
          next.delete(conversationId);
          return next;
        });
      }
    },
    [onPinConversation],
  );

  const grouped = groupConversationsByDate(conversations);
  const isFiltered = searchQuery.trim() !== '';

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col rounded-xl border border-border/70 bg-card">
      <div className="flex shrink-0 flex-col gap-2 border-b border-border/60 p-2.5">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onNewConversation}
          className="h-9 w-full cursor-pointer justify-center gap-1.5"
        >
          <SquarePenIcon aria-hidden="true" className="size-3.5" />
          Percakapan baru
        </Button>
        <form onSubmit={handleSearchSubmit}>
          <InputGroup className="h-9 rounded-md border-border bg-background shadow-xs">
            <InputGroupAddon align="inline-start">
              <SearchIcon className="size-4 text-muted-foreground" aria-hidden="true" />
            </InputGroupAddon>
            <InputGroupInput
              type="search"
              value={draftQuery}
              onChange={(event) => setDraftQuery(event.target.value)}
              placeholder="Cari riwayat termuat..."
              aria-label="Cari percakapan termuat"
              className="placeholder:text-[13px]"
            />
            {hasInputValue ? (
              <InputGroupAddon align="inline-end">
                <InputGroupButton
                  size="icon-xs"
                  onClick={handleClearSearch}
                  aria-label="Hapus pencarian percakapan"
                >
                  <XIcon className="size-3.5" aria-hidden="true" />
                </InputGroupButton>
              </InputGroupAddon>
            ) : null}
          </InputGroup>
        </form>
      </div>

      <div className="scrollbar-thin flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-2">
        {loading && conversations.length === 0 ? (
          <ChatHistorySkeleton />
        ) : error !== null ? (
          <ChatErrorAlert
            title="Riwayat gagal dimuat"
            message={error}
            onRetry={onRetry}
          />
        ) : grouped.length === 0 ? (
          <ChatHistoryEmpty isFiltered={isFiltered} />
        ) : (
          grouped.map((group) => (
            <section key={group.label} className="flex flex-col gap-1">
              <h3 className="px-1.5 py-0.5 text-xs font-medium text-muted-foreground">
                {group.label}
              </h3>
              <ul className="flex flex-col gap-0.5">
                {group.items.map((conversation) => (
                  <ChatHistoryItem
                    key={conversation.id}
                    conversation={conversation}
                    isActive={conversation.id === activeConversationId}
                    isPinning={pinningIds.has(conversation.id)}
                    onSelect={onSelectConversation}
                    onTogglePin={
                      onPinConversation !== undefined
                        ? (id, pinned) => {
                            void handleTogglePin(id, pinned);
                          }
                        : undefined
                    }
                    onRequestRename={
                      onRenameConversation !== undefined ? setRenameTarget : undefined
                    }
                    onRequestDelete={
                      onDeleteConversation !== undefined ? setDeleteTarget : undefined
                    }
                  />
                ))}
              </ul>
            </section>
          ))
        )}
      </div>

      {onRenameConversation !== undefined ? (
        <ChatRenameConversationDialog
          conversation={renameTarget}
          open={renameTarget !== null}
          onOpenChange={(open) => {
            if (!open) {
              setRenameTarget(null);
            }
          }}
          onRename={onRenameConversation}
        />
      ) : null}

      {onDeleteConversation !== undefined ? (
        <ChatDeleteConversationDialog
          conversation={deleteTarget}
          open={deleteTarget !== null}
          onOpenChange={(open) => {
            if (!open) {
              setDeleteTarget(null);
            }
          }}
          onConfirmDelete={onDeleteConversation}
        />
      ) : null}
    </div>
  );
}
