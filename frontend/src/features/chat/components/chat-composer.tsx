import type {
  Attachment,
  AutocompleteOptions,
  ComposerValue,
  Trigger,
} from '@mirayavandiepen/bricka';
import { ChatComposerPrimitive } from '@/components/custom/chat-composer-primitive';
import { cn } from '@/lib/utils';
import type { AgentMode } from '@/features/chat/types/schema';
import {
  CHAT_ACCEPTED_FILE_TYPES,
  CHAT_MAX_MESSAGE_LENGTH,
} from '@/features/chat/utils/chat-commands';
import { ChatModeSelector } from '@/features/chat/components/chat-mode-selector';

export interface ChatComposerProps {
  readonly value: ComposerValue;
  readonly onValueChange: (value: ComposerValue) => void;
  readonly attachments: Attachment[];
  readonly onAttachmentsChange: (attachments: Attachment[]) => void;
  readonly onFiles: (files: File[]) => void;
  readonly triggers?: Trigger[];
  readonly autocomplete?: AutocompleteOptions;
  readonly duplicateWarning?: string | null;
  readonly mode: AgentMode;
  readonly onModeChange: (mode: AgentMode) => void;
  readonly charCount: number;
  readonly isOverLimit: boolean;
  readonly isSubmitting: boolean;
  readonly isStreaming: boolean;
  readonly isCancelling: boolean;
  readonly submitError: string | null;
  readonly onSubmitText: (text: string) => void;
  readonly onStop: () => void;
  readonly disabled?: boolean;
}

const NEAR_LIMIT_THRESHOLD = 3600;

export function ChatComposer({
  value,
  onValueChange,
  attachments,
  onAttachmentsChange,
  onFiles,
  triggers,
  autocomplete,
  duplicateWarning = null,
  mode,
  onModeChange,
  charCount,
  isOverLimit,
  isSubmitting,
  isStreaming,
  isCancelling,
  submitError,
  onSubmitText,
  onStop,
  disabled = false,
}: ChatComposerProps) {
  const showCounter = charCount >= NEAR_LIMIT_THRESHOLD;

  return (
    <div className="pointer-events-none shrink-0 bg-transparent px-4 pt-2 pb-3.5">
      <div className="pointer-events-auto mx-auto flex w-full max-w-3xl flex-col gap-2">
        {duplicateWarning !== null ? (
          <p role="status" className="text-xs font-medium text-warning-soft-foreground">
            {duplicateWarning}
          </p>
        ) : null}
        {submitError !== null ? (
          <p role="alert" className="text-xs font-medium text-destructive">
            {submitError}
          </p>
        ) : null}
        <ChatComposerPrimitive
          maxLength={CHAT_MAX_MESSAGE_LENGTH}
          placeholder="@ file, / skills, # stok & kontak"
          disabled={disabled || isCancelling}
          isStreaming={isStreaming || isSubmitting}
          stopDisabled={isCancelling || !isStreaming}
          submitDisabled={isOverLimit || isSubmitting}
          value={value}
          onValueChange={onValueChange}
          attachments={attachments}
          onAttachmentsChange={onAttachmentsChange}
          acceptFiles={CHAT_ACCEPTED_FILE_TYPES}
          onFiles={onFiles}
          triggers={triggers}
          autocomplete={autocomplete}
          onSubmitText={onSubmitText}
          onStop={onStop}
          footerStart={
            <div className="flex min-w-0 items-center gap-1.5">
              <ChatModeSelector
                mode={mode}
                onModeChange={onModeChange}
                disabled={disabled || isStreaming || isSubmitting}
              />
              {showCounter ? (
                <span
                  className={cn(
                    'text-xs tabular-nums',
                    isOverLimit ? 'font-medium text-destructive' : 'text-muted-foreground',
                  )}
                >
                  {charCount}/{CHAT_MAX_MESSAGE_LENGTH}
                </span>
              ) : null}
            </div>
          }
        />
      </div>
    </div>
  );
}
