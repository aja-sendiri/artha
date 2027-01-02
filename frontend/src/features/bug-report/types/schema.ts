import { z } from 'zod';

export const BUG_TITLE_MIN = 3;
export const BUG_TITLE_MAX = 120;
export const BUG_DESCRIPTION_MIN = 10;
export const BUG_DESCRIPTION_MAX = 4000;
export const BUG_SCREENSHOT_MAX_BYTES = 5 * 1024 * 1024;
export const BUG_SCREENSHOT_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;
export const bugReportScreenshotMimeSchema = z.enum(BUG_SCREENSHOT_MIME_TYPES);
export type BugReportScreenshotMime = z.infer<typeof bugReportScreenshotMimeSchema>;
export const BUG_SCREENSHOT_ACCEPT = BUG_SCREENSHOT_MIME_TYPES.join(',');

export const BUG_REPORT_STATUSES = ['queued', 'syncing', 'synced', 'failed'] as const;
export const bugReportStatusSchema = z.enum(BUG_REPORT_STATUSES);
export type BugReportStatus = z.infer<typeof bugReportStatusSchema>;

export const BUG_REPORT_CATEGORIES = ['ui', 'chat', 'email', 'sync', 'other'] as const;
export const bugReportCategorySchema = z.enum(BUG_REPORT_CATEGORIES);
export type BugReportCategory = z.infer<typeof bugReportCategorySchema>;

export const BUG_CATEGORY_OPTIONS: ReadonlyArray<{
  readonly value: BugReportCategory;
  readonly label: string;
}> = [
  { value: 'ui', label: 'Tampilan / UI' },
  { value: 'chat', label: 'Chat AI' },
  { value: 'email', label: 'Email' },
  { value: 'sync', label: 'Sinkronisasi data' },
  { value: 'other', label: 'Lainnya' },
];

export const BUG_PAGE_OPTIONS: ReadonlyArray<{
  readonly value: string;
  readonly label: string;
}> = [
  { value: '/', label: 'Dashboard (/)' },
  { value: '/chat', label: 'Chat AI (/chat)' },
  { value: '/approvals', label: 'Persetujuan (/approvals)' },
  { value: '/inventory', label: 'Stok & Kontak (/inventory)' },
  { value: '/files', label: 'Files (/files)' },
  { value: '/scheduled-tasks', label: 'Otomasi (/scheduled-tasks)' },
  { value: '/notifications', label: 'Notifikasi (/notifications)' },
  { value: '/skills', label: 'Skills (/skills)' },
  { value: '/settings', label: 'Pengaturan (/settings)' },
  { value: '/bug-report', label: 'Laporkan Bug (/bug-report)' },
  { value: 'custom', label: 'Halaman lainnya...' },
];

export function resolveBugReportPageUrl(selectedPage: string, customPage: string): string | null {
  if (selectedPage !== 'custom') {
    return selectedPage.slice(0, 500);
  }
  const trimmed = customPage.trim();
  if (trimmed === '') {
    return readBugReportContext().page_url;
  }
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('/')) {
    return trimmed.slice(0, 500);
  }
  return `/${trimmed}`.slice(0, 500);
}

export const bugReportResourceSchema = z.object({
  id: z.uuid(),
  code: z.string().min(1),
  title: z.string(),
  description: z.string(),
  category: bugReportCategorySchema,
  page_url: z.string().nullable(),
  user_agent: z.string().nullable(),
  status: bugReportStatusSchema,
  request_id: z.string(),
  github_issue_number: z.number().int().positive().nullable(),
  github_issue_url: z.string().nullable(),
  error_message: z.string().nullable(),
  synced_at: z.string().nullable(),
  retry_count: z.number().int().nonnegative(),
  screenshot: z
    .object({
      file_name: z.string().min(1),
      mime_type: bugReportScreenshotMimeSchema,
      file_size: z.number().int().positive(),
    })
    .nullable(),
  created_at: z.string(),
  updated_at: z.string(),
});

export type BugReportResource = z.infer<typeof bugReportResourceSchema>;

export const bugReportsListResourceSchema = z.object({
  items: z.array(bugReportResourceSchema),
});

export type BugReportsListResource = z.infer<typeof bugReportsListResourceSchema>;

export interface BugReportScreenshotResource {
  readonly file_name: string;
  readonly mime_type: BugReportScreenshotMime;
  readonly file_size: number;
}

export interface BugReportScreenshotDownloadResource {
  readonly url: string;
  readonly expires_in: number;
  readonly file_name: string;
}

export const bugReportScreenshotDownloadSchema = z.object({
  url: z.string(),
  expires_in: z.number().int().positive(),
  file_name: z.string(),
});

export function isBugReportScreenshotDownloadResource(
  value: unknown,
): value is BugReportScreenshotDownloadResource {
  return bugReportScreenshotDownloadSchema.safeParse(value).success;
}

export interface CreateBugReportPayload {
  readonly title: string;
  readonly description: string;
  readonly category: BugReportCategory;
  readonly page_url?: string | null;
  readonly user_agent?: string | null;
  readonly request_id: string;
  readonly screenshot?: File | null;
}

export function validateBugReportScreenshot(file: File | null): string | null {
  if (file === null) {
    return null;
  }
  const mime = bugReportScreenshotMimeSchema.safeParse(file.type.toLowerCase());
  if (!mime.success) {
    return 'Format lampiran tidak didukung. Gunakan gambar PNG, JPG, atau WebP.';
  }
  if (file.size === 0) {
    return 'Berkas lampiran kosong tidak bisa diunggah.';
  }
  if (file.size > BUG_SCREENSHOT_MAX_BYTES) {
    return 'Ukuran lampiran screenshot maksimal 5 MB.';
  }
  return null;
}

export interface BugReportFormErrors {
  readonly title?: string | undefined;
  readonly description?: string | undefined;
  readonly category?: string | undefined;
}

export function isBugReportResource(value: unknown): value is BugReportResource {
  return bugReportResourceSchema.safeParse(value).success;
}

export function isBugReportsListResource(value: unknown): value is BugReportsListResource {
  return bugReportsListResourceSchema.safeParse(value).success;
}

export function createBugReportRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

export function readBugReportContext(): {
  readonly page_url: string | null;
  readonly user_agent: string | null;
} {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return { page_url: null, user_agent: null };
  }
  return {
    page_url: `${window.location.origin}${window.location.pathname}`.slice(0, 500),
    user_agent: navigator.userAgent.slice(0, 300),
  };
}

export function validateBugReportFields(input: {
  readonly title: string;
  readonly description: string;
  readonly category?: BugReportCategory | '';
}): BugReportFormErrors {
  const title = input.title.trim();
  const description = input.description.trim();
  const errors: { title?: string; description?: string; category?: string } = {};

  if (title.length < BUG_TITLE_MIN) {
    errors.title = `Judul bug minimal ${BUG_TITLE_MIN} karakter.`;
  } else if (title.length > BUG_TITLE_MAX) {
    errors.title = `Judul bug maksimal ${BUG_TITLE_MAX} karakter.`;
  }

  if (description.length < BUG_DESCRIPTION_MIN) {
    errors.description = `Deskripsi bug minimal ${BUG_DESCRIPTION_MIN} karakter.`;
  } else if (description.length > BUG_DESCRIPTION_MAX) {
    errors.description = `Deskripsi bug maksimal ${BUG_DESCRIPTION_MAX} karakter.`;
  }

  if (input.category === '') {
    errors.category = 'Pilih kategori bug terlebih dahulu.';
  }

  return errors;
}

export function hasBugReportFormErrors(errors: BugReportFormErrors): boolean {
  return (
    errors.title !== undefined ||
    errors.description !== undefined ||
    errors.category !== undefined
  );
}
