import { z } from 'zod';
import {
  approvalActionTypeSchema,
  approvalRiskLevelSchema,
  approvalStatusSchema,
} from '@/features/approvals';
import { isSafeInternalPath } from '@/features/dashboard/utils/dashboard-formatters';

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

function hasUniqueIds(items: readonly { readonly i: string }[]): boolean {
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
      .refine(hasUniqueIds)
      .refine((items) => fitsWithinGridRules(items, 4)),
    md: z
      .array(dashboardLayoutItemSchema)
      .max(DASHBOARD_WIDGET_IDS.length)
      .refine(hasUniqueIds)
      .refine((items) => fitsWithinGridRules(items, 2)),
    hidden: z
      .array(dashboardWidgetIdSchema)
      .max(DASHBOARD_WIDGET_IDS.length)
      .refine((ids) => new Set(ids).size === ids.length),
  })
  .strict();

export type DashboardLayoutState = z.infer<typeof dashboardLayoutStateSchema>;

export const dashboardSeriesPointSchema = z.object({
  timestamp: z.string(),
  label: z.string(),
  value: z.number().finite().min(0),
});

export type DashboardSeriesPoint = z.infer<typeof dashboardSeriesPointSchema>;

export const dashboardBreakdownItemSchema = z.object({
  key: z.string(),
  label: z.string(),
  count: z.number().int().min(0),
  href: z.string().refine(isSafeInternalPath),
});

export type DashboardBreakdownItem = z.infer<typeof dashboardBreakdownItemSchema>;

export const dashboardMetricSeriesSchema = z.object({
  total: z.number().int().min(0),
  current: z.number().int().min(0),
  previous: z.number().int().min(0),
  is_truncated: z.boolean().optional(),
  series: z.array(dashboardSeriesPointSchema).max(48),
  breakdown: z.array(dashboardBreakdownItemSchema).max(12),
});

export type DashboardMetricSeries = z.infer<typeof dashboardMetricSeriesSchema>;

export const dashboardDraftPreviewSchema = z.object({
  id: z.string(),
  title: z.string(),
  action_type: approvalActionTypeSchema,
  status: approvalStatusSchema,
  total_amount: z.number().nullable(),
  risk_level: approvalRiskLevelSchema,
  created_at: z.string(),
});

export type DashboardDraftPreview = z.infer<typeof dashboardDraftPreviewSchema>;

export const dashboardActivitySchema = z.object({
  id: z.string(),
  entity_type: z.string(),
  entity_id: z.string().nullable(),
  event: z.string(),
  created_at: z.string(),
});

export type DashboardActivity = z.infer<typeof dashboardActivitySchema>;

export const dashboardSnapshotSchema = z.object({
  range: dashboardRangeSchema,
  range_start: z.string(),
  range_end: z.string(),
  previous_start: z.string(),
  generated_at: z.string(),
  metrics: z.object({
    pending: dashboardMetricSeriesSchema,
    executed: dashboardMetricSeriesSchema,
    files: dashboardMetricSeriesSchema,
    chats: dashboardMetricSeriesSchema,
  }),
  pending_drafts: z.array(dashboardDraftPreviewSchema).max(20),
  recent_activities: z.array(dashboardActivitySchema).max(20),
  layout: dashboardLayoutStateSchema.nullable(),
});

export type DashboardSnapshot = z.infer<typeof dashboardSnapshotSchema>;

export const dashboardLayoutResponseSchema = z.object({
  layout: dashboardLayoutStateSchema,
});

export type DashboardLayoutResponse = z.infer<typeof dashboardLayoutResponseSchema>;

export function isDashboardSnapshot(data: unknown): data is DashboardSnapshot {
  return dashboardSnapshotSchema.safeParse(data).success;
}

export function isDashboardLayoutResponse(data: unknown): data is DashboardLayoutResponse {
  return dashboardLayoutResponseSchema.safeParse(data).success;
}

export type DashboardKpiMetricKey = 'pending' | 'executed' | 'files' | 'chats';

export interface DashboardWidgetMeta {
  readonly id: DashboardWidgetId;
  readonly label: string;
  readonly description: string;
}

export const DASHBOARD_WIDGET_META: readonly DashboardWidgetMeta[] = [
  {
    id: 'kpi-pending',
    label: 'Menunggu Persetujuan',
    description: 'Jumlah draf menunggu tinjauan dan tren masuk.',
  },
  {
    id: 'kpi-executed',
    label: 'Aksi Selesai',
    description: 'Aksi yang berhasil dijalankan pada rentang waktu terpilih.',
  },
  {
    id: 'kpi-files',
    label: 'Berkas Tersimpan',
    description: 'Dokumen baru yang ditambahkan ke pustaka berkas.',
  },
  {
    id: 'kpi-chats',
    label: 'Percakapan AI',
    description: 'Sesi percakapan baru pada workspace aktif.',
  },
  {
    id: 'quick-actions',
    label: 'Aksi Cepat',
    description: 'Pintasan menuju Chat AI, Files, dan Persetujuan.',
  },
  {
    id: 'pending-drafts',
    label: 'Perlu Persetujuan',
    description: 'Daftar ringkas usulan terbaru yang menunggu keputusan.',
  },
  {
    id: 'recent-activity',
    label: 'Aktivitas Terbaru',
    description: 'Riwayat singkat kejadian operasional di workspace.',
  },
];
