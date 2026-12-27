import { z } from 'zod';
import type { ApprovalActionType, ApprovalRiskLevel, ApprovalStatus } from '../approvals/approvals.dto.js';

export const MAX_DASHBOARD_EVENT_ROWS = 1000;
export const MAX_DASHBOARD_LAYOUT_BYTES = 16 * 1024;

export const DASHBOARD_RANGES = ['24h', '3d', '7d'] as const;
export const dashboardRangeSchema = z.enum(DASHBOARD_RANGES);
export type DashboardRange = z.infer<typeof dashboardRangeSchema>;

export const DASHBOARD_WIDGET_IDS = [
  'kpi-pending',
  'kpi-executed',
  'kpi-files',
  'kpi-chats',
  'quick-actions',
  'pending-drafts',
  'recent-activity',
] as const;

export const dashboardWidgetIdSchema = z.enum(DASHBOARD_WIDGET_IDS);
export type DashboardWidgetId = z.infer<typeof dashboardWidgetIdSchema>;

export const dashboardLayoutItemSchema = z
  .object({
    i: dashboardWidgetIdSchema,
    x: z.number().int().min(0).max(3),
    y: z.number().int().min(0).max(100),
    w: z.number().int().min(1).max(4),
    h: z.number().int().min(1).max(4),
  })
  .strict();

export type DashboardLayoutItem = z.infer<typeof dashboardLayoutItemSchema>;

function hasUniqueWidgetIds(items: readonly { readonly i: string }[]): boolean {
  return new Set(items.map((item) => item.i)).size === items.length;
}

function fitsWithinGridRules(
  items: readonly DashboardLayoutItem[],
  maxCols: number,
): boolean {
  return items.every((item) => {
    if (item.x + item.w > maxCols) {
      return false;
    }
    if (item.i === 'quick-actions') {
      return item.w === maxCols && item.h === 1;
    }
    return item.w >= 1 && item.w <= 2 && item.h >= 2 && item.h <= 4;
  });
}

export const dashboardLayoutStateSchema = z
  .object({
    lg: z
      .array(dashboardLayoutItemSchema)
      .max(DASHBOARD_WIDGET_IDS.length)
      .refine(hasUniqueWidgetIds, 'ID widget duplikat pada tata letak desktop.')
      .refine((items) => fitsWithinGridRules(items, 4), 'Koordinat widget melewati batas kolom desktop.'),
    md: z
      .array(dashboardLayoutItemSchema)
      .max(DASHBOARD_WIDGET_IDS.length)
      .refine(hasUniqueWidgetIds, 'ID widget duplikat pada tata letak tablet.')
      .refine((items) => fitsWithinGridRules(items, 2), 'Koordinat widget melewati batas kolom tablet.'),
    hidden: z
      .array(dashboardWidgetIdSchema)
      .max(DASHBOARD_WIDGET_IDS.length)
      .refine((ids) => new Set(ids).size === ids.length, 'ID widget tersembunyi duplikat.'),
  })
  .strict();

export type DashboardLayoutState = z.infer<typeof dashboardLayoutStateSchema>;

export const DEFAULT_DASHBOARD_LAYOUT_STATE: DashboardLayoutState = {
  lg: [
    { i: 'kpi-pending', x: 0, y: 0, w: 1, h: 2 },
    { i: 'kpi-executed', x: 1, y: 0, w: 1, h: 2 },
    { i: 'kpi-files', x: 2, y: 0, w: 1, h: 2 },
    { i: 'kpi-chats', x: 3, y: 0, w: 1, h: 2 },
    { i: 'quick-actions', x: 0, y: 2, w: 4, h: 1 },
    { i: 'pending-drafts', x: 0, y: 3, w: 2, h: 2 },
    { i: 'recent-activity', x: 2, y: 3, w: 2, h: 2 },
  ],
  md: [
    { i: 'kpi-pending', x: 0, y: 0, w: 1, h: 2 },
    { i: 'kpi-executed', x: 1, y: 0, w: 1, h: 2 },
    { i: 'kpi-files', x: 0, y: 2, w: 1, h: 2 },
    { i: 'kpi-chats', x: 1, y: 2, w: 1, h: 2 },
    { i: 'quick-actions', x: 0, y: 4, w: 2, h: 1 },
    { i: 'pending-drafts', x: 0, y: 5, w: 2, h: 2 },
    { i: 'recent-activity', x: 0, y: 7, w: 2, h: 2 },
  ],
  hidden: [],
};

export interface DashboardDraftEventRowDto {
  readonly status: ApprovalStatus;
  readonly action_type: ApprovalActionType;
  readonly timestamp: string;
}

export interface DashboardFileEventRowDto {
  readonly source_type: string;
  readonly created_at: string;
}

export interface DashboardChatEventRowDto {
  readonly id: string;
  readonly title: string | null;
  readonly created_at: string;
}

export interface DashboardPendingDraftRowDto {
  readonly id: string;
  readonly title: string;
  readonly action_type: ApprovalActionType;
  readonly status: ApprovalStatus;
  readonly total_amount: number | string | null;
  readonly duplicate_warning: string | null;
  readonly confidence_score?: number | string | null | undefined;
  readonly created_at: string;
}

export interface DashboardActivityRowDto {
  readonly id: string;
  readonly entity_type: string;
  readonly entity_id: string | null;
  readonly event: string;
  readonly created_at: string;
}

export interface DashboardSeriesPoint {
  readonly timestamp: string;
  readonly label: string;
  readonly value: number;
}

export interface DashboardBreakdownItem {
  readonly key: string;
  readonly label: string;
  readonly count: number;
  readonly href: string;
}

export interface DashboardMetricSeries {
  readonly total: number;
  readonly current: number;
  readonly previous: number;
  readonly is_truncated: boolean;
  readonly series: DashboardSeriesPoint[];
  readonly breakdown: DashboardBreakdownItem[];
}

export interface DashboardDraftPreviewResource {
  readonly id: string;
  readonly title: string;
  readonly action_type: ApprovalActionType;
  readonly status: ApprovalStatus;
  readonly total_amount: number | null;
  readonly risk_level: ApprovalRiskLevel;
  readonly created_at: string;
}

export interface DashboardActivityResource {
  readonly id: string;
  readonly entity_type: string;
  readonly entity_id: string | null;
  readonly event: string;
  readonly created_at: string;
}

export interface DashboardSnapshotDto {
  readonly range: DashboardRange;
  readonly range_start: string;
  readonly range_end: string;
  readonly previous_start: string;
  readonly generated_at: string;
  readonly metrics: {
    readonly pending: DashboardMetricSeries;
    readonly executed: DashboardMetricSeries;
    readonly files: DashboardMetricSeries;
    readonly chats: DashboardMetricSeries;
  };
  readonly pending_drafts: DashboardPendingDraftRowDto[];
  readonly recent_activities: DashboardActivityRowDto[];
  readonly layout: DashboardLayoutState | null;
}

export interface DashboardSnapshotResource {
  readonly range: DashboardRange;
  readonly range_start: string;
  readonly range_end: string;
  readonly previous_start: string;
  readonly generated_at: string;
  readonly metrics: {
    readonly pending: DashboardMetricSeries;
    readonly executed: DashboardMetricSeries;
    readonly files: DashboardMetricSeries;
    readonly chats: DashboardMetricSeries;
  };
  readonly pending_drafts: DashboardDraftPreviewResource[];
  readonly recent_activities: DashboardActivityResource[];
  readonly layout: DashboardLayoutState | null;
}

export interface DashboardRepository {
  workspaceExistsForOwner(workspaceId: string, userId: string): Promise<boolean>;
  countPendingDrafts(userId: string, workspaceId: string): Promise<number>;
  countExecutedDrafts(userId: string, workspaceId: string): Promise<number>;
  countLibraryFiles(userId: string, workspaceId: string): Promise<number>;
  countConversations(userId: string, workspaceId: string): Promise<number>;
  listDraftEventsSince(
    userId: string,
    workspaceId: string,
    status: 'pending_review' | 'executed',
    sinceIso: string,
  ): Promise<DashboardDraftEventRowDto[]>;
  listFileEventsSince(
    userId: string,
    workspaceId: string,
    sinceIso: string,
  ): Promise<DashboardFileEventRowDto[]>;
  listChatEventsSince(
    userId: string,
    workspaceId: string,
    sinceIso: string,
  ): Promise<DashboardChatEventRowDto[]>;
  listPendingDrafts(
    userId: string,
    workspaceId: string,
    limit: number,
  ): Promise<DashboardPendingDraftRowDto[]>;
  listRecentActivities(
    userId: string,
    workspaceId: string,
    sinceIso: string,
    limit: number,
  ): Promise<DashboardActivityRowDto[]>;
  findDashboardLayout(
    userId: string,
    workspaceId: string,
  ): Promise<DashboardLayoutState | null>;
  upsertDashboardLayout(
    userId: string,
    workspaceId: string,
    layout: DashboardLayoutState,
  ): Promise<DashboardLayoutState>;
}
