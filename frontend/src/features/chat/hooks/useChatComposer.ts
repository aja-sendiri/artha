import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { getText, type Attachment, type ComposerValue } from '@mirayavandiepen/bricka';
import {
  contextCreateResourceSchema,
  type AttachedContextFile,
  type ContextCreateResource,
} from '@/features/chat/types/schema';
import {
  CHAT_MAX_ATTACHMENTS,
  CHAT_MAX_MESSAGE_LENGTH,
  validateChatUploadFile,
} from '@/features/chat/utils/chat-commands';
import { readComposerText, writeComposerText } from '@/features/chat/utils/chat-preferences-storage';
import {
  extractMentionedContextFiles,
  extractSkillIdsFromValue,
  mergeUniqueContextFiles,
} from '@/features/chat/utils/chat-composer-triggers';
import {
  extractEntityMentionIdsFromValue,
  type EntityMentionIds,
} from '@/features/chat/utils/chat-inventory-trigger';
import {
  buildMessagePartsFromComposerValue,
  type MessageDisplayPart,
} from '@/features/chat/utils/chat-message-parts';

export interface UseChatComposerOptions {
  readonly storageKey: string | null;
  readonly isStreaming: boolean;
  readonly onSendMessage: (
    content: string,
    idempotencyKey: string,
    contextFiles: readonly AttachedContextFile[],
    skillIds?: readonly string[],
    entityMentions?: EntityMentionIds,
    parts?: readonly MessageDisplayPart[],
  ) => Promise<void>;
  readonly onUploadFile?: (file: File) => Promise<ContextCreateResource>;
}

export interface UseChatComposerResult {
  readonly value: ComposerValue;
  readonly setValue: (next: ComposerValue) => void;
  readonly attachments: Attachment[];
  readonly setAttachments: (next: Attachment[]) => void;
  readonly handleFiles: (files: File[]) => void;
  readonly duplicateWarning: string | null;
  readonly plainText: string;
  readonly charCount: number;
  readonly isOverLimit: boolean;
  readonly isSubmitting: boolean;
  readonly isUploadingFiles: boolean;
  readonly submitError: string | null;
  readonly submitText: (rawText: string) => Promise<void>;
  readonly clearError: () => void;
}

function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `chat-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function extractAttachedContextFiles(
  attachments: readonly Attachment[],
): AttachedContextFile[] {
  const files: AttachedContextFile[] = [];
  for (const attachment of attachments) {
    if (attachment.status !== 'ready') {
      continue;
    }
    const parsed = contextCreateResourceSchema.safeParse(attachment.data);
    if (!parsed.success) {
      continue;
    }
    const item = parsed.data.item;
    files.push({
      id: item.id,
      file_name: item.file_name,
      mime_type: item.mime_type,
      source_type: item.source_type,
      size_bytes: item.file_size,
    });
  }
  return files;
}

export function useChatComposer({
  storageKey,
  isStreaming,
  onSendMessage,
  onUploadFile,
}: UseChatComposerOptions): UseChatComposerResult {
  const [composerText, setComposerText] = useState(() => ({
    key: storageKey,
    value: readComposerText(storageKey),
  }));
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const pendingLockRef = useRef(false);
  const storageKeyRef = useRef(storageKey);
  useLayoutEffect(() => {
    storageKeyRef.current = storageKey;
  }, [storageKey]);

  if (composerText.key !== storageKey) {
    setComposerText({ key: storageKey, value: readComposerText(storageKey) });
    setAttachments([]);
    setSubmitError(null);
  }

  const { value } = composerText;
  const setValue = useCallback(
    (next: ComposerValue) => {
      writeComposerText(storageKey, next);
      setComposerText((prev) => (prev.key === storageKey ? { ...prev, value: next } : prev));
    },
    [storageKey],
  );

  const plainText = useMemo(() => getText(value), [value]);
  const charCount = plainText.trim().length;
  const isOverLimit = charCount > CHAT_MAX_MESSAGE_LENGTH;
  const isUploadingFiles = useMemo(
    () => attachments.some((item) => item.status === 'uploading'),
    [attachments],
  );
  const duplicateWarning = useMemo(() => {
    for (const attachment of attachments) {
      const parsed = contextCreateResourceSchema.safeParse(attachment.data);
      if (parsed.success && parsed.data.is_duplicate && parsed.data.duplicate_warning) {
        return parsed.data.duplicate_warning;
      }
    }
    return null;
  }, [attachments]);

  const handleFiles = useCallback(
    (files: File[]) => {
      if (files.length === 0 || onUploadFile === undefined) {
        return;
      }
      setSubmitError(null);

      const remainingSlots = Math.max(0, CHAT_MAX_ATTACHMENTS - attachments.length);
      if (remainingSlots === 0) {
        setSubmitError(`Maksimal ${CHAT_MAX_ATTACHMENTS} berkas lampiran per pesan.`);
        return;
      }

      for (const file of files.slice(0, remainingSlots)) {
        const validationError = validateChatUploadFile(file);
        if (validationError !== null) {
          setSubmitError(validationError);
          continue;
        }

        const attachmentId = createIdempotencyKey();
        const nextAttachment: Attachment = {
          id: attachmentId,
          name: file.name,
          mimeType: file.type || undefined,
          file,
          status: 'uploading',
        };
        setAttachments((prev) => [...prev, nextAttachment]);

        const originStorageKey = storageKeyRef.current;
        void onUploadFile(file)
          .then((result) => {
            if (storageKeyRef.current !== originStorageKey) {
              return;
            }
            setAttachments((prev) =>
              prev.map((item) =>
                item.id === attachmentId
                  ? { ...item, status: 'ready', data: result }
                  : item,
              ),
            );
          })
          .catch((err: unknown) => {
            if (storageKeyRef.current !== originStorageKey) {
              return;
            }
            const message =
              err instanceof Error ? err.message : `Gagal mengunggah "${file.name}".`;
            setSubmitError(message);
            setAttachments((prev) =>
              prev.map((item) =>
                item.id === attachmentId
                  ? { ...item, status: 'error', error: message }
                  : item,
              ),
            );
          });
      }
    },
    [attachments.length, onUploadFile],
  );

  const submitText = useCallback(
    async (rawText: string) => {
      const trimmed = rawText.trim();
      const skillIds = extractSkillIdsFromValue(value);
      const entityMentions = extractEntityMentionIdsFromValue(value);
      const hasMentions =
        entityMentions.productIds.length > 0 || entityMentions.contactIds.length > 0;
      if (
        (trimmed === '' && skillIds.length === 0 && !hasMentions) ||
        trimmed.length > CHAT_MAX_MESSAGE_LENGTH
      ) {
        return;
      }
      if (isStreaming || isUploadingFiles || pendingLockRef.current) {
        return;
      }
      pendingLockRef.current = true;
      setIsSubmitting(true);
      setSubmitError(null);
      const previousValue = value;
      const previousAttachments = attachments;
      const parts = buildMessagePartsFromComposerValue(previousValue);
      const uploadedFiles = extractAttachedContextFiles(previousAttachments);
      const mentionedFiles = extractMentionedContextFiles(previousValue);
      const contextFiles = mergeUniqueContextFiles(uploadedFiles, mentionedFiles);
      const originStorageKey = storageKeyRef.current;
      setValue([]);
      setAttachments([]);
      try {
        await onSendMessage(
          trimmed,
          createIdempotencyKey(),
          contextFiles,
          skillIds,
          entityMentions,
          parts,
        );
      } catch (err: unknown) {
        if (storageKeyRef.current === originStorageKey) {
          setComposerText((prev) => {
            if (prev.key !== originStorageKey || prev.value.length > 0) {
              return prev;
            }
            writeComposerText(originStorageKey, previousValue);
            return { key: originStorageKey, value: previousValue };
          });
          setAttachments((prev) => (prev.length === 0 ? previousAttachments : prev));
          const message =
            err instanceof Error ? err.message : 'Gagal mengirim pesan. Coba lagi.';
          setSubmitError(message);
        }
      } finally {
        pendingLockRef.current = false;
        setIsSubmitting(false);
      }
    },
    [attachments, isStreaming, isUploadingFiles, onSendMessage, setValue, value],
  );

  const clearError = useCallback(() => {
    setSubmitError(null);
  }, []);

  return {
    value,
    setValue,
    attachments,
    setAttachments,
    handleFiles,
    duplicateWarning,
    plainText,
    charCount,
    isOverLimit,
    isSubmitting,
    isUploadingFiles,
    submitError,
    submitText,
    clearError,
  };
}
