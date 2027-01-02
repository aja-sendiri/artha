import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import {
  createBugReportRequestId,
  hasBugReportFormErrors,
  readBugReportContext,
  resolveBugReportPageUrl,
  validateBugReportFields,
  validateBugReportScreenshot,
  type BugReportCategory,
  type BugReportFormErrors,
  type BugReportResource,
} from '@/features/bug-report/types/schema';
import {
  BUG_DESCRIPTION_MAX,
  BUG_TITLE_MAX,
} from '@/features/bug-report/types/schema';

export interface UseBugReportFormParams {
  readonly activeWorkspaceId: string | null;
  readonly isRefreshing: boolean;
  readonly onSubmit: (input: {
    readonly title: string;
    readonly description: string;
    readonly category: BugReportCategory;
    readonly page_url: string | null;
    readonly user_agent: string | null;
    readonly request_id: string;
    readonly screenshot: File | null;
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
  useEffect(() => {
    onSubmittedRef.current = onSubmitted;
  }, [onSubmitted]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [descriptionHtml, setDescriptionHtml] = useState('');
  const [category, setCategory] = useState<BugReportCategory | ''>('');
  const [selectedPage, setSelectedPage] = useState<string>('/');
  const [customPage, setCustomPage] = useState<string>('');
  const [touched, setTouched] = useState({ title: false, description: false, category: false });
  const [submitted, setSubmitted] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [lastCreated, setLastCreated] = useState<BugReportResource | null>(null);
  const [requestId, setRequestId] = useState<string>(() => createBugReportRequestId());
  const [screenshot, setScreenshot] = useState<File | null>(null);
  const [screenshotError, setScreenshotError] = useState<string | null>(null);
  const [trackedWorkspaceId, setTrackedWorkspaceId] = useState<string | null>(activeWorkspaceId);
  const isSavingRef = useRef(false);

  if (trackedWorkspaceId !== activeWorkspaceId) {
    setTrackedWorkspaceId(activeWorkspaceId);
    setServerError(null);
    setLastCreated(null);
    setScreenshot(null);
    setScreenshotError(null);
    setRequestId(createBugReportRequestId());
  }

  const validationErrors = useMemo<BugReportFormErrors>(
    () => validateBugReportFields({ title, description, category }),
    [title, description, category],
  );
  const showTitleError = (touched.title || submitted) && validationErrors.title !== undefined;
  const showDescriptionError =
    (touched.description || submitted) && validationErrors.description !== undefined;
  const showCategoryError =
    (touched.category || submitted) && validationErrors.category !== undefined;
  const hasErrors = hasBugReportFormErrors(validationErrors) || screenshotError !== null;

  const handleTitleChange = useCallback((value: string) => {
    setTitle(value);
    setServerError(null);
  }, []);

  const handleDescriptionChange = useCallback((value: string) => {
    setDescription(value);
    setServerError(null);
  }, []);

  const handleDescriptionRichChange = useCallback(
    (next: { readonly text: string; readonly html: string }) => {
      setDescription(next.text);
      setDescriptionHtml(next.html);
      setServerError(null);
    },
    [],
  );

  const handleTitleBlur = useCallback(() => {
    setTouched((prev) => ({ ...prev, title: true }));
  }, []);

  const handleDescriptionBlur = useCallback(() => {
    setTouched((prev) => ({ ...prev, description: true }));
  }, []);

  const handleCategoryChange = useCallback((value: BugReportCategory) => {
    setCategory(value);
    setTouched((prev) => ({ ...prev, category: true }));
    setServerError(null);
  }, []);

  const handleCategoryBlur = useCallback(() => {
    setTouched((prev) => ({ ...prev, category: true }));
  }, []);

  const handleScreenshotChange = useCallback((file: File | null) => {
    const error = file === null ? null : validateBugReportScreenshot(file);
    if (error !== null) {
      setScreenshotError(error);
      return;
    }
    setScreenshotError(null);
    setServerError(null);
    setScreenshot(file);
  }, []);

  const handleScreenshotRemove = useCallback(() => {
    setScreenshot(null);
    setScreenshotError(null);
    setServerError(null);
  }, []);

  const handleSubmit = useCallback(
    async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      if (isSavingRef.current || isRefreshing) {
        return;
      }
      setSubmitted(true);
      setTouched({ title: true, description: true, category: true });
      if (hasErrors || category === '') {
        return;
      }
      isSavingRef.current = true;
      setIsSaving(true);
      setServerError(null);
      const context = readBugReportContext();
      const result = await onSubmit({
        title: title.trim(),
        description: description.trim(),
        category,
        page_url: resolveBugReportPageUrl(selectedPage, customPage),
        user_agent: context.user_agent,
        request_id: requestId,
        screenshot,
      });
      isSavingRef.current = false;
      setIsSaving(false);
      if (result.ok) {
        setTitle('');
        setDescription('');
        setDescriptionHtml('');
        setCategory('');
        setSelectedPage('/');
        setCustomPage('');
        setScreenshot(null);
        setScreenshotError(null);
        setTouched({ title: false, description: false, category: false });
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
    [
      category,
      customPage,
      description,
      hasErrors,
      isRefreshing,
      onSubmit,
      requestId,
      screenshot,
      selectedPage,
      title,
    ],
  );

  const handleSelectedPageChange = useCallback((next: string) => {
    setSelectedPage(next);
    setServerError(null);
  }, []);

  const handleCustomPageChange = useCallback((next: string) => {
    setCustomPage(next);
    setServerError(null);
  }, []);

  return {
    title,
    description,
    descriptionHtml,
    category,
    selectedPage,
    customPage,
    screenshot,
    titleMaxLength: BUG_TITLE_MAX,
    descriptionMaxLength: BUG_DESCRIPTION_MAX,
    titleError: showTitleError ? validationErrors.title ?? null : null,
    descriptionError: showDescriptionError ? validationErrors.description ?? null : null,
    categoryError: showCategoryError ? validationErrors.category ?? null : null,
    screenshotError,
    isSaving,
    serverError,
    lastCreated,
    handleTitleChange,
    handleDescriptionChange,
    handleDescriptionRichChange,
    handleCategoryChange,
    handleCategoryBlur,
    handleSelectedPageChange,
    handleCustomPageChange,
    handleScreenshotChange,
    handleScreenshotRemove,
    handleTitleBlur,
    handleDescriptionBlur,
    handleSubmit,
  };
}
