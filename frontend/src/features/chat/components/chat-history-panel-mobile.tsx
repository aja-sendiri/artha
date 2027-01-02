import { useCallback, useState } from 'react';
import { SearchIcon, SquarePenIcon, XIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '@/components/ui/input-group';
import { SheetClose } from '@/components/ui/sheet';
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

export interface ChatHistoryPanelMobileProps {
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

export function ChatHistoryPanelMobile({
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
}: ChatHistoryPanelMobileProps) {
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
    <div className="flex h-full min-h-0 flex-col bg-card">
      <div className="flex shrink-0 flex-col gap-2.5 border-b border-border p-3">
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={onNewConversation}
            className="min-h-11 flex-1 cursor-pointer justify-center gap-2"
          >
            <SquarePenIcon className="size-4" aria-hidden="true" />
            <span>Percakapan Baru</span>
          </Button>
          <SheetClose asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Tutup riwayat percakapan"
              className="size-11 shrink-0 cursor-pointer"
            >
              <XIcon className="size-4" aria-hidden="true" />
            </Button>
          </SheetClose>
        </div>
        <form onSubmit={handleSearchSubmit}>
          <InputGroup className="h-11 rounded-md border-border bg-background shadow-xs">
            <InputGroupAddon align="inline-start">
              <SearchIcon className="size-4 text-muted-foreground" aria-hidden="true" />
            </InputGroupAddon>
            <InputGroupInput
              type="search"
              value={draftQuery}
              onChange={(event) => setDraftQuery(event.target.value)}
              placeholder="Cari riwayat termuat..."
              aria-label="Cari percakapan termuat"
              className="text-base placeholder:text-[13px]"
            />
            {hasInputValue ? (
              <InputGroupAddon align="inline-end">
                <InputGroupButton
                  size="icon-sm"
                  onClick={handleClearSearch}
                  aria-label="Hapus pencarian percakapan"
                  className="min-h-11 min-w-11"
                >
                  <XIcon className="size-4" aria-hidden="true" />
                </InputGroupButton>
              </InputGroupAddon>
            ) : null}
          </InputGroup>
        </form>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-3 pb-safe">
        {loading && conversations.length === 0 ? (
          <ChatHistorySkeleton compact />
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
              <h3 className="px-1 py-1 text-xs font-medium text-muted-foreground">
                {group.label}
              </h3>
              <ul className="flex flex-col gap-1">
                {group.items.map((conversation) => (
                  <ChatHistoryItem
                    key={conversation.id}
                    conversation={conversation}
                    isActive={conversation.id === activeConversationId}
                    compact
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
