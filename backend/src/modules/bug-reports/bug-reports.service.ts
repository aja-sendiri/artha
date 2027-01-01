import { AppException } from '../../exceptions/app-exception.js';
import { env } from '../../config/env.js';
import { isUniqueViolation } from '../../lib/db-helpers.js';
import type { JobQueue } from '../../jobs/job-queue.dto.js';
import { getJobQueue } from '../../jobs/job-queue.js';
import type {
  BugReportRecord,
  BugReportScreenshotDownloadResource,
  BugReportsRepository,
  CreateBugReportInputDto,
  ListBugReportsQueryDto,
} from './bug-reports.dto.js';
import { BUG_REPORT_SCREENSHOT_SIGNED_URL_TTL_SECONDS } from './bug-reports.dto.js';
import { defaultBugReportsRepository } from './bug-reports.repository.js';

export interface BugReportsServiceDeps {
  readonly repo?: BugReportsRepository | undefined;
  readonly enqueueSync?:
    | ((payload: {
        readonly bug_report_id: string;
        readonly user_id: string;
        readonly workspace_id: string;
      }, options?: { readonly idempotencyKey?: string }) => Promise<unknown>)
    | undefined;
  readonly jobQueue?: JobQueue | undefined;
}

function resolveEnqueueSync(
  deps?: BugReportsServiceDeps,
): (payload: {
  readonly bug_report_id: string;
  readonly user_id: string;
  readonly workspace_id: string;
}, options?: { readonly idempotencyKey?: string }) => Promise<unknown> {
  if (deps?.enqueueSync !== undefined) {
    return deps.enqueueSync;
  }
  const queue = deps?.jobQueue ?? getJobQueue();
  const enqueue = queue.enqueueBugReportSync;
  if (enqueue === undefined) {
    return async () => {
      throw new Error('enqueueBugReportSync is not configured.');
    };
  }
  return (payload, options) => enqueue.call(queue, payload, options);
}

export async function listBugReports(
  userId: string,
  workspaceId: string,
  query: ListBugReportsQueryDto,
  deps?: BugReportsServiceDeps,
): Promise<BugReportRecord[]> {
  const repo = deps?.repo ?? defaultBugReportsRepository;
  return repo.listByUser(userId, workspaceId, query);
}

export async function createBugReport(
  userId: string,
  workspaceId: string,
  input: CreateBugReportInputDto,
  deps?: BugReportsServiceDeps,
): Promise<BugReportRecord> {
  const repo = deps?.repo ?? defaultBugReportsRepository;
  const existing = await repo.findByRequestId(userId, workspaceId, input.request_id);
  if (existing !== null) {
    return existing;
  }
  const dailyLimit = env.bugReportDailyLimit;
  const dailyCount = await repo.countByUserSince(
    userId,
    new Date(Date.now() - 86_400_000).toISOString(),
  );
  if (dailyCount >= dailyLimit) {
    throw new AppException(
      429,
      `Kuota laporan bug harian Anda telah tercapai (maksimal ${dailyLimit} laporan per hari).`,
    );
  }
  const screenshot = input.screenshot ?? null;
  const screenshotPath =
    screenshot === null ? null : buildScreenshotStoragePath(userId, workspaceId, screenshot.mime_type);
  if (screenshot !== null && screenshotPath !== null) {
    await repo.uploadScreenshot(screenshotPath, screenshot.bytes, screenshot.mime_type);
  }
  let report: BugReportRecord;
  try {
    report = await repo.createForUser(userId, workspaceId, {
      ...input,
      screenshot_path: screenshotPath,
    });
  } catch (error: unknown) {
    if (screenshotPath !== null) {
      await repo.removeScreenshot(screenshotPath);
    }
    if (!isUniqueViolation(error)) {
      throw error;
    }
    const raced = await repo.findByRequestId(userId, workspaceId, input.request_id);
    if (raced !== null) {
      return raced;
    }
    throw error;
  }
  try {
    await resolveEnqueueSync(deps)({
      bug_report_id: report.id,
      user_id: userId,
      workspace_id: workspaceId,
    });
  } catch (error: unknown) {
    const code =
      typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string'
        ? error.code
        : null;
    console.error(
      JSON.stringify({
        timestamp: new Date().toISOString(),
        scope: 'bug_reports_service',
        operation: 'enqueueSync',
        bug_report_id: report.id,
        request_id: input.request_id,
        code,
      }),
    );
    const marked = await markSyncFailed(repo, report, userId, workspaceId, 'Gagal menjadwalkan pengiriman laporan. Silakan coba kirim ulang.');
    return marked ?? report;
  }
  return report;
}

async function markSyncFailed(
  repo: BugReportsRepository,
  report: BugReportRecord,
  userId: string,
  workspaceId: string,
  message: string,
): Promise<BugReportRecord | null> {
  try {
    return await repo.markFailedById(report.id, userId, workspaceId, message);
  } catch (error: unknown) {
    const code =
      typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string'
        ? error.code
        : null;
    console.error(
      JSON.stringify({
        timestamp: new Date().toISOString(),
        scope: 'bug_reports_service',
        operation: 'markSyncFailed',
        bug_report_id: report.id,
        code,
      }),
    );
    return null;
  }
}

const SCREENSHOT_EXTENSION_BY_MIME: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};

export function buildScreenshotStoragePath(
  userId: string,
  workspaceId: string,
  mimeType: string,
): string {
  const extension = SCREENSHOT_EXTENSION_BY_MIME[mimeType] ?? 'png';
  return `${userId}/${workspaceId}/${crypto.randomUUID()}.${extension}`;
}

export async function getBugReportScreenshotDownload(
  id: string,
  userId: string,
  workspaceId: string,
  deps?: BugReportsServiceDeps,
): Promise<BugReportScreenshotDownloadResource> {
  const repo = deps?.repo ?? defaultBugReportsRepository;
  const existing = await repo.findById(id, userId, workspaceId);
  if (existing === null) {
    throw new AppException(404, 'Laporan bug tidak ditemukan.');
  }
  if (existing.screenshot_path === null || existing.screenshot_file_name === null) {
    throw new AppException(404, 'Laporan bug ini tidak memiliki lampiran screenshot.');
  }
  const url = await repo.createScreenshotSignedUrl(
    existing.screenshot_path,
    BUG_REPORT_SCREENSHOT_SIGNED_URL_TTL_SECONDS,
  );
  if (url === null) {
    throw new AppException(500, 'Gagal membuat tautan unduhan lampiran.');
  }
  return {
    url,
    expires_in: BUG_REPORT_SCREENSHOT_SIGNED_URL_TTL_SECONDS,
    file_name: existing.screenshot_file_name,
  };
}

export async function retryBugReport(
  id: string,
  userId: string,
  workspaceId: string,
  deps?: BugReportsServiceDeps,
): Promise<BugReportRecord> {
  const repo = deps?.repo ?? defaultBugReportsRepository;
  const existing = await repo.findById(id, userId, workspaceId);
  if (existing === null) {
    throw new AppException(404, 'Laporan bug tidak ditemukan.');
  }
  if (existing.status !== 'failed' || existing.github_issue_url !== null) {
    throw new AppException(409, 'Hanya laporan berstatus gagal yang dapat dikirim ulang.');
  }
  const reset = await repo.resetFailedForRetry(id, userId, workspaceId);
  if (reset === null) {
    throw new AppException(409, 'Laporan bug sudah diproses ulang.');
  }
  try {
    await resolveEnqueueSync(deps)(
      { bug_report_id: reset.id, user_id: userId, workspace_id: workspaceId },
      { idempotencyKey: `bug_report_sync:${reset.id}:retry:${reset.retry_count}` },
    );
  } catch (error: unknown) {
    const code =
      typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string'
        ? error.code
        : null;
    console.error(
      JSON.stringify({
        timestamp: new Date().toISOString(),
        scope: 'bug_reports_service',
        operation: 'enqueueRetrySync',
        bug_report_id: reset.id,
        code,
      }),
    );
    const marked = await markSyncFailed(repo, reset, userId, workspaceId, 'Gagal menjadwalkan pengiriman ulang laporan. Silakan coba lagi.');
    return marked ?? reset;
  }
  return reset;
}
