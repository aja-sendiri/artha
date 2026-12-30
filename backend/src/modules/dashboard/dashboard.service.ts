import { AppException } from '../../exceptions/app-exception.js';
import type { ApprovalActionType } from '../approvals/approvals.dto.js';
import {
  MAX_DASHBOARD_EVENT_ROWS,
  type DashboardBreakdownItem,
  type DashboardChatEventRowDto,
  type DashboardDraftEventRowDto,
  type DashboardFileEventRowDto,
  type DashboardLayoutState,
  type DashboardMetricSeries,
  type DashboardRange,
  type DashboardRepository,
  type DashboardSeriesPoint,
  type DashboardSnapshotDto,
} from './dashboard.dto.js';
import { defaultDashboardRepository } from './dashboard.repository.js';

export { defaultDashboardRepository } from './dashboard.repository.js';

const PENDING_DRAFTS_LIMIT = 5;
const RECENT_ACTIVITIES_LIMIT = 8;
const MAX_BREAKDOWN_ITEMS = 6;
const HOUR_MS = 3_600_000;

const TIME_FORMATTER = new Intl.DateTimeFormat('id-ID', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
  timeZone: 'Asia/Jakarta',
});

const DATE_TIME_FORMATTER = new Intl.DateTimeFormat('id-ID', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
  timeZone: 'Asia/Jakarta',
});

const RANGE_CONFIG: Record<
  DashboardRange,
  { readonly durationMs: number; readonly bucketCount: number; readonly includeDate: boolean }
> = {
  '24h': { durationMs: 24 * HOUR_MS, bucketCount: 24, includeDate: false },
  '3d': { durationMs: 72 * HOUR_MS, bucketCount: 24, includeDate: true },
  '7d': { durationMs: 168 * HOUR_MS, bucketCount: 14, includeDate: true },
};

const ACTION_TYPE_LABELS: Record<ApprovalActionType, string> = {
  record_purchase: 'Catat pembelian',
  record_sale: 'Catat penjualan',
  stock_adjustment: 'Penyesuaian stok',
  purchase_order_draft: 'Draf pesanan (PO)',
  invoice_draft: 'Draf invoice',
  followup_message: 'Tindak lanjut tagihan',
  google_sheet_create: 'Buat Google Sheets',
  google_sheet_append_rows: 'Tambah baris Google Sheets',
  google_sheet_update_range: 'Ubah sel Google Sheets',
  google_doc_create: 'Buat Google Docs',
  google_doc_edit_text: 'Edit Google Docs',
  google_calendar_event_create: 'Buat jadwal Google Calendar',
  google_calendar_event_update: 'Ubah jadwal Google Calendar',
};

const SOURCE_TYPE_LABELS = new Map<string, string>([
  ['pdf', 'Dokumen PDF'],
  ['xlsx', 'Spreadsheet Excel'],
  ['image', 'Gambar / Struk'],
  ['zip', 'Arsip ZIP'],
  ['chat_text', 'Teks Chat'],
]);

function formatBucketLabel(timestampMs: number, includeDate: boolean): string {
  return (includeDate ? DATE_TIME_FORMATTER : TIME_FORMATTER).format(new Date(timestampMs));
}

function buildMetricSeries(
  total: number,
  timestamps: readonly string[],
  rangeStartMs: number,
  rangeEndMs: number,
  previousStartMs: number,
  bucketCount: number,
  includeDate: boolean,
  breakdown: DashboardBreakdownItem[],
): DashboardMetricSeries {
  const bucketMs = (rangeEndMs - rangeStartMs) / bucketCount;
  const counts = new Array<number>(bucketCount).fill(0);
  let current = 0;
  let previous = 0;

  for (const rawTs of timestamps) {
    const ms = Date.parse(rawTs);
    if (!Number.isFinite(ms)) {
      continue;
    }
    if (ms >= rangeStartMs && ms <= rangeEndMs) {
      current += 1;
      const rawIdx = Math.floor((ms - rangeStartMs) / bucketMs);
      const clampedIdx = Math.min(bucketCount - 1, Math.max(0, rawIdx));
      counts[clampedIdx] = (counts[clampedIdx] ?? 0) + 1;
    } else if (ms >= previousStartMs && ms < rangeStartMs) {
      previous += 1;
    }
  }

  const series: DashboardSeriesPoint[] = counts.map((value, idx) => {
    const bucketStartMs = rangeStartMs + idx * bucketMs;
    const displayMs = Math.floor(bucketStartMs / HOUR_MS) * HOUR_MS;
    return {
      timestamp: new Date(bucketStartMs).toISOString(),
      label: formatBucketLabel(displayMs, includeDate),
      value,
    };
  });

  return {
    total,
    current,
    previous,
    is_truncated: timestamps.length >= MAX_DASHBOARD_EVENT_ROWS,
    series,
    breakdown,
  };
}

function buildDraftBreakdown(
  events: readonly DashboardDraftEventRowDto[],
  rangeStartMs: number,
  rangeEndMs: number,
  status: 'pending_review' | 'executed',
): DashboardBreakdownItem[] {
  const tally = new Map<ApprovalActionType, number>();
  for (const row of events) {
    const ms = Date.parse(row.timestamp);
    if (!Number.isFinite(ms) || ms < rangeStartMs || ms > rangeEndMs) {
      continue;
    }
    tally.set(row.action_type, (tally.get(row.action_type) ?? 0) + 1);
  }
  return Array.from(tally.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, MAX_BREAKDOWN_ITEMS)
    .map(([key, count]) => ({
      key,
      label: ACTION_TYPE_LABELS[key],
      count,
      href: `/approvals?status=${status}&type=${key}`,
    }));
}

function buildFileBreakdown(
  events: readonly DashboardFileEventRowDto[],
  rangeStartMs: number,
  rangeEndMs: number,
): DashboardBreakdownItem[] {
  const tally = new Map<string, number>();
  for (const row of events) {
    const ms = Date.parse(row.created_at);
    if (!Number.isFinite(ms) || ms < rangeStartMs || ms > rangeEndMs) {
      continue;
    }
    tally.set(row.source_type, (tally.get(row.source_type) ?? 0) + 1);
  }
  return Array.from(tally.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, MAX_BREAKDOWN_ITEMS)
    .map(([key, count]) => ({
      key,
      label: SOURCE_TYPE_LABELS.get(key) ?? 'Berkas lainnya',
      count,
      href: '/files',
    }));
}

function buildChatBreakdown(
  events: readonly DashboardChatEventRowDto[],
  rangeStartMs: number,
  rangeEndMs: number,
): DashboardBreakdownItem[] {
  return events
    .filter((row) => {
      const ms = Date.parse(row.created_at);
      return Number.isFinite(ms) && ms >= rangeStartMs && ms <= rangeEndMs;
    })
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
    .slice(0, MAX_BREAKDOWN_ITEMS)
    .map((row) => ({
      key: row.id,
      label: row.title !== null && row.title.trim() !== '' ? row.title.trim() : 'Percakapan tanpa judul',
      count: 1,
      href: '/chat',
    }));
}

async function assertWorkspaceOwnership(
  workspaceId: string,
  userId: string,
  repo: DashboardRepository,
): Promise<void> {
  const ownsWorkspace = await repo.workspaceExistsForOwner(workspaceId, userId);
  if (!ownsWorkspace) {
    throw new AppException(404, 'Workspace tidak ditemukan.');
  }
}

export async function getDashboardSnapshot(
  userId: string,
  workspaceId: string,
  range: DashboardRange,
  repo: DashboardRepository = defaultDashboardRepository,
  nowFn: () => Date = () => new Date(),
): Promise<DashboardSnapshotDto> {
  await assertWorkspaceOwnership(workspaceId, userId, repo);

  const nowDate = nowFn();
  const rangeEndMs = nowDate.getTime();
  const config = RANGE_CONFIG[range];
  const rangeStartMs = rangeEndMs - config.durationMs;
  const previousStartMs = rangeStartMs - config.durationMs;
  const rangeStartIso = new Date(rangeStartMs).toISOString();
  const previousStartIso = new Date(previousStartMs).toISOString();

  const [
    pendingTotal,
    executedTotal,
    filesTotal,
    chatsTotal,
    pendingEvents,
    executedEvents,
    fileEvents,
    chatEvents,
    pendingDrafts,
    recentActivities,
    layout,
  ] = await Promise.all([
    repo.countPendingDrafts(userId, workspaceId),
    repo.countExecutedDrafts(userId, workspaceId),
    repo.countLibraryFiles(userId, workspaceId),
    repo.countConversations(userId, workspaceId),
    repo.listDraftEventsSince(userId, workspaceId, 'pending_review', previousStartIso),
    repo.listDraftEventsSince(userId, workspaceId, 'executed', previousStartIso),
    repo.listFileEventsSince(userId, workspaceId, previousStartIso),
    repo.listChatEventsSince(userId, workspaceId, previousStartIso),
    repo.listPendingDrafts(userId, workspaceId, PENDING_DRAFTS_LIMIT),
    repo.listRecentActivities(userId, workspaceId, rangeStartIso, RECENT_ACTIVITIES_LIMIT),
    repo.findDashboardLayout(userId, workspaceId),
  ]);

  return {
    range,
    range_start: new Date(rangeStartMs).toISOString(),
    range_end: new Date(rangeEndMs).toISOString(),
    previous_start: previousStartIso,
    generated_at: nowDate.toISOString(),
    metrics: {
      pending: buildMetricSeries(
        pendingTotal,
        pendingEvents.map((row) => row.timestamp),
        rangeStartMs,
        rangeEndMs,
        previousStartMs,
        config.bucketCount,
        config.includeDate,
        buildDraftBreakdown(pendingEvents, rangeStartMs, rangeEndMs, 'pending_review'),
      ),
      executed: buildMetricSeries(
        executedTotal,
        executedEvents.map((row) => row.timestamp),
        rangeStartMs,
        rangeEndMs,
        previousStartMs,
        config.bucketCount,
        config.includeDate,
        buildDraftBreakdown(executedEvents, rangeStartMs, rangeEndMs, 'executed'),
      ),
      files: buildMetricSeries(
        filesTotal,
        fileEvents.map((row) => row.created_at),
        rangeStartMs,
        rangeEndMs,
        previousStartMs,
        config.bucketCount,
        config.includeDate,
        buildFileBreakdown(fileEvents, rangeStartMs, rangeEndMs),
      ),
      chats: buildMetricSeries(
        chatsTotal,
        chatEvents.map((row) => row.created_at),
        rangeStartMs,
        rangeEndMs,
        previousStartMs,
        config.bucketCount,
        config.includeDate,
        buildChatBreakdown(chatEvents, rangeStartMs, rangeEndMs),
      ),
    },
    pending_drafts: pendingDrafts,
    recent_activities: recentActivities,
    layout,
  };
}

export async function updateDashboardLayout(
  userId: string,
  workspaceId: string,
  layout: DashboardLayoutState,
  repo: DashboardRepository = defaultDashboardRepository,
): Promise<DashboardLayoutState> {
  await assertWorkspaceOwnership(workspaceId, userId, repo);
  return repo.upsertDashboardLayout(userId, workspaceId, layout);
}
