import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import {
  BUG_DESCRIPTION_MAX,
  BUG_TITLE_MAX,
  createBugReportRequestId,
  hasBugReportFormErrors,
  validateBugReportFields,
  type BugReportFormErrors,
  type BugReportResource,
} from '@/features/bug-report/types/schema';

export interface UseBugReportFormParams {
  readonly activeWorkspaceId: string | null;
  readonly isRefreshing: boolean;
  readonly onSubmit: (input: {
    readonly title: string;
    readonly description: string;
    readonly request_id: string;
  }) => Promise<{
    readonly ok: boolean;
    readonly error: string | null;
    readonly created?: BugReportResource | undefined;
  }>;
  readonly onSubmitted?: ((report: BugReportResource) => void) | undefined;
}

export function useBugReportForm({
  activeWorkspaceId,
  isRefreshing,
  onSubmit,
  onSubmitted,
}: UseBugReportFormParams) {
  const onSubmittedRef = useRef(onSubmitted);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [touched, setTouched] = useState({ title: false, description: false });
  const [submitted, setSubmitted] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [lastCreated, setLastCreated] = useState<BugReportResource | null>(null);
  const [requestId, setRequestId] = useState<string>(() => createBugReportRequestId());
  const [trackedWorkspaceId, setTrackedWorkspaceId] = useState<string | null>(activeWorkspaceId);
  const isSavingRef = useRef(false);

  if (trackedWorkspaceId !== activeWorkspaceId) {
    setTrackedWorkspaceId(activeWorkspaceId);
    setServerError(null);
    setLastCreated(null);
    setRequestId(createBugReportRequestId());
  }

  useEffect(() => {
    onSubmittedRef.current = onSubmitted;
  }, [onSubmitted]);

  const validationErrors = useMemo<BugReportFormErrors>(
    () => validateBugReportFields({ title, description }),
    [title, description],
  );
  const showTitleError = (touched.title || submitted) && validationErrors.title !== undefined;
  const showDescriptionError =
    (touched.description || submitted) && validationErrors.description !== undefined;
  const hasErrors = hasBugReportFormErrors(validationErrors);

  const handleTitleChange = useCallback((value: string) => {
    setTitle(value);
    setServerError(null);
  }, []);

  const handleDescriptionChange = useCallback((value: string) => {
    setDescription(value);
    setServerError(null);
  }, []);

  const handleTitleBlur = useCallback(() => {
    setTouched((prev) => ({ ...prev, title: true }));
  }, []);

  const handleDescriptionBlur = useCallback(() => {
    setTouched((prev) => ({ ...prev, description: true }));
  }, []);

  const handleSubmit = useCallback(
    async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      if (isSavingRef.current || isRefreshing) {
        return;
      }
      setSubmitted(true);
      setTouched({ title: true, description: true });
      if (hasErrors) {
        return;
      }
      isSavingRef.current = true;
      setIsSaving(true);
      setServerError(null);
      const result = await onSubmit({
        title: title.trim(),
        description: description.trim(),
        request_id: requestId,
      });
      isSavingRef.current = false;
      setIsSaving(false);
      if (result.ok) {
        setTitle('');
        setDescription('');
        setTouched({ title: false, description: false });
        setSubmitted(false);
        setLastCreated(result.created ?? null);
        setRequestId(createBugReportRequestId());
        if (result.created !== undefined) {
          onSubmittedRef.current?.(result.created);
        }
        return;
      }
      if (result.error !== null) {
        setServerError(result.error);
      }
    },
    [description, hasErrors, isRefreshing, onSubmit, requestId, title],
  );

  return {
    title,
    description,
    titleMaxLength: BUG_TITLE_MAX,
    descriptionMaxLength: BUG_DESCRIPTION_MAX,
    titleError: showTitleError ? validationErrors.title ?? null : null,
    descriptionError: showDescriptionError ? validationErrors.description ?? null : null,
    isSaving,
    serverError,
    lastCreated,
    handleTitleChange,
    handleDescriptionChange,
    handleTitleBlur,
    handleDescriptionBlur,
    handleSubmit,
  };
}
