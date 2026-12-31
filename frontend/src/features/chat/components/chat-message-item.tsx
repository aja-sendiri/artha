import { memo } from 'react';
import { CheckIcon, CopyIcon, PackageIcon, Undo2Icon, UserIcon } from 'lucide-react';
import { ChatMarkdown } from '@/components/custom/chat-markdown';
import {
  Attachment,
  AttachmentContent,
  AttachmentDescription,
  AttachmentMedia,
  AttachmentTitle,
} from '@/components/ui/attachment';
import { Bubble, BubbleContent } from '@/components/ui/bubble';
import { Button } from '@/components/ui/button';
import {
  Message,
  MessageContent,
  MessageFooter,
} from '@/components/ui/message';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { DEFAULT_SKILL_ICON, SkillIcon } from '@/features/skills';
import { cn } from '@/lib/utils';
import { isOptimisticMessage } from '@/features/chat/hooks/chat-state';
import { useChatMessageActions } from '@/features/chat/hooks/useChatMessageActions';
import type { ChatMessageResource } from '@/features/chat/types/schema';
import { formatFileSize } from '@/features/chat/utils/chat-commands';
import {
  formatFullMessageDateTime,
  formatRelativeMessageTime,
} from '@/features/chat/utils/chat-formatters';
import {
  parseMessageDisplayParts,
  type MessageTokenPart,
} from '@/features/chat/utils/chat-message-parts';
import googleDocsIcon from '@/assets/integrations/google-docs.svg';
import googleSheetsIcon from '@/assets/integrations/google-sheets.svg';
import { FileTypeIcon } from '@/features/chat/components/file-type-icon';
import { resolveFileTokenType } from '@/features/chat/utils/file-token-meta';

function FileChipIcon({
  fileName,
  mimeType,
  sourceType,
  className,
}: {
  readonly fileName: string;
  readonly mimeType: string | null;
  readonly sourceType: MessageTokenPart['source_type'] | null;
  readonly className: string;
}) {
  const fileTokenType = resolveFileTokenType({ fileName, mimeType, sourceType });
  if (fileTokenType === 'google-doc') {
    return (
      <img
        src={googleDocsIcon}
        alt=""
        aria-hidden="true"
        className={cn(className, 'shrink-0 object-contain')}
      />
    );
  }
  if (fileTokenType === 'google-sheet') {
    return (
      <img
        src={googleSheetsIcon}
        alt=""
        aria-hidden="true"
        className={cn(className, 'shrink-0 object-contain')}
      />
    );
  }
  return (
    <FileTypeIcon
      fileName={fileName}
      mimeType={mimeType}
      sourceType={sourceType}
      className={cn(className, 'shrink-0')}
    />
  );
}

const TOKEN_PILL_CLASS =
  'bricka-token inline-flex max-w-full items-center gap-1 rounded-full border px-2 py-0.5 align-[-1px] text-[0.875em] font-medium leading-tight';

function UserMessageTokenPill({ token }: { readonly token: MessageTokenPart }) {
  if (token.trigger === '/') {
    return (
      <span className={TOKEN_PILL_CLASS} data-trigger="/" data-type="skill">
        <SkillIcon
          name={token.icon ?? DEFAULT_SKILL_ICON}
          className="size-3 shrink-0"
        />
        <span className="truncate">/{token.label}</span>
      </span>
    );
  }
  const isLegacyEntityToken =
    token.kind !== undefined ||
    token.id.startsWith('contact:') ||
    token.id.startsWith('product:');
  const isFileToken =
    token.file_name !== undefined ||
    token.source_type !== undefined ||
    (token.trigger === '#' && !isLegacyEntityToken);
  if (isFileToken) {
    const fileTokenType = resolveFileTokenType({
      fileName: token.file_name ?? token.label,
      mimeType: token.mime_type ?? null,
      sourceType: token.source_type ?? null,
    });
    return (
      <span className={TOKEN_PILL_CLASS} data-trigger="#" data-type={fileTokenType}>
        <FileChipIcon
          fileName={token.file_name ?? token.label}
          mimeType={token.mime_type ?? null}
          sourceType={token.source_type ?? null}
          className="size-3"
        />
        <span className="truncate">{token.label}</span>
      </span>
    );
  }
  const isContact = token.kind === 'contact' || token.id.startsWith('contact:');
  const Icon = isContact ? UserIcon : PackageIcon;
  return (
    <span
      className={TOKEN_PILL_CLASS}
      data-trigger="@"
      data-type={isContact ? 'contact' : 'product'}
    >
      <Icon className="size-3 shrink-0" aria-hidden="true" />
      <span className="truncate">{token.label}</span>
    </span>
  );
}

export interface ChatMessageItemProps {
  readonly message: ChatMessageResource;
  readonly isMobile?: boolean;
  readonly onRewind?: (message: ChatMessageResource) => void;
}

export const ChatMessageItem = memo(function ChatMessageItem({
  message,
  isMobile = false,
  onRewind,
}: ChatMessageItemProps) {
  const { copied, handleCopy } = useChatMessageActions(message.content);

  if (message.role === 'system' || message.role === 'tool') {
    return null;
  }

  const isUser = message.role === 'user';
  const relativeTime = formatRelativeMessageTime(message.created_at);
  const fullDateTime = formatFullMessageDateTime(message.created_at);
  const contextFiles = message.context_files ?? [];
  const displayParts = isUser ? parseMessageDisplayParts(message.parts) : null;
  const iconButtonClass = cn(
    'cursor-pointer rounded-full text-muted-foreground hover:bg-muted hover:text-foreground',
    isMobile ? 'min-h-11 min-w-11' : 'size-6',
  );

  return (
    <Message
      align={isUser ? 'end' : 'start'}
      className={cn('w-full', !isUser && 'chat-message-fade-in')}
    >
      <MessageContent className={cn('gap-1.5', isUser ? 'items-end' : 'items-start')}>
        {isUser && contextFiles.length > 0 ? (
          <div className="flex max-w-[85%] flex-wrap justify-end gap-1.5 md:max-w-[75%]">
            {contextFiles.map((file) => {
              const sizeLabel = formatFileSize(file.size_bytes);
              return (
                <Attachment
                  key={file.id}
                  size="sm"
                  state="done"
                  className="min-w-0 flex-nowrap gap-2.5 bg-card has-data-[slot=attachment-media]:py-2 has-data-[slot=attachment-media]:pl-2 has-data-[slot=attachment-media]:pr-3.5"
                >
                  <AttachmentMedia variant="icon">
                    <FileChipIcon
                      fileName={file.file_name}
                      mimeType={file.mime_type}
                      sourceType={file.source_type}
                      className="size-3.5 text-muted-foreground"
                    />
                  </AttachmentMedia>
                  <AttachmentContent>
                    <AttachmentTitle className="max-w-44">{file.file_name}</AttachmentTitle>
                    {sizeLabel !== '' ? (
                      <AttachmentDescription>{sizeLabel}</AttachmentDescription>
                    ) : null}
                  </AttachmentContent>
                </Attachment>
              );
            })}
          </div>
        ) : null}

        <Bubble
          variant={isUser ? 'muted' : 'ghost'}
          align={isUser ? 'end' : 'start'}
          className={cn(isUser ? 'max-w-[85%] md:max-w-[75%]' : 'w-full max-w-full')}
        >
          <BubbleContent
            className={cn(
              isUser
                ? 'border-border bg-chat-user-bubble px-4 py-2.5 text-foreground'
                : 'w-full',
            )}
          >
            {isUser ? (
              <p className="text-sm leading-relaxed wrap-break-word whitespace-pre-wrap">
                {displayParts !== null
                  ? displayParts.map((part, index) =>
                      part.type === 'text' ? (
                        <span key={`t-${index}`}>{part.text}</span>
                      ) : (
                        <UserMessageTokenPill
                          key={`k-${part.trigger}-${part.id}-${index}`}
                          token={part}
                        />
                      ),
                    )
                  : message.content}
              </p>
            ) : (
              <ChatMarkdown content={message.content} />
            )}
          </BubbleContent>
        </Bubble>

        {isUser ? (
          <MessageFooter
            className={cn(
              'flex items-center justify-end px-1 text-[11px] text-muted-foreground opacity-100',
              isMobile ? 'min-h-11 gap-0.5' : 'h-6 gap-2',
            )}
          >
            {relativeTime !== '' ? (
              <Tooltip>
                <TooltipTrigger asChild>
                  <span className="cursor-default tabular-nums">{relativeTime}</span>
                </TooltipTrigger>
                {fullDateTime !== '' ? (
                  <TooltipContent side="top" className="px-2 py-1 text-[11px]">
                    {fullDateTime}
                  </TooltipContent>
                ) : null}
              </Tooltip>
            ) : null}
            {onRewind !== undefined && !isOptimisticMessage(message) ? (
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                onClick={() => onRewind(message)}
                aria-label="Putar balik ke pesan ini"
                title="Putar balik ke pesan ini"
                className={iconButtonClass}
              >
                <Undo2Icon aria-hidden="true" className="size-3.5" />
              </Button>
            ) : null}
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              onClick={handleCopy}
              aria-label={copied ? 'Pesan disalin' : 'Salin pesan'}
              className={iconButtonClass}
            >
              {copied ? (
                <CheckIcon aria-hidden="true" className="size-3.5" />
              ) : (
                <CopyIcon aria-hidden="true" className="size-3.5" />
              )}
            </Button>
          </MessageFooter>
        ) : (
          <MessageFooter className="flex items-center gap-0.5 px-0 text-muted-foreground">
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              onClick={handleCopy}
              aria-label={copied ? 'Pesan disalin' : 'Salin pesan'}
              className={iconButtonClass}
            >
              {copied ? (
                <CheckIcon aria-hidden="true" className="size-3.5" />
              ) : (
                <CopyIcon aria-hidden="true" className="size-3.5" />
              )}
            </Button>
          </MessageFooter>
        )}
      </MessageContent>
    </Message>
  );
});
