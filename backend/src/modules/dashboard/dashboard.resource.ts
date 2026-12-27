import { computeRiskLevel } from '../approvals/approvals.resource.js';
import type {
  DashboardActivityResource,
  DashboardActivityRowDto,
  DashboardDraftPreviewResource,
  DashboardPendingDraftRowDto,
  DashboardSnapshotDto,
  DashboardSnapshotResource,
} from './dashboard.dto.js';

function parseNumeric(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined) {
    return null;
  }
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function toDraftPreviewResource(row: DashboardPendingDraftRowDto): DashboardDraftPreviewResource {
  const totalAmount = parseNumeric(row.total_amount);
  const rawConfidence = parseNumeric(row.confidence_score);
  const clampedConfidence =
    rawConfidence === null ? 0 : Math.min(100, Math.max(0, rawConfidence));

  return {
    id: row.id,
    title: row.title,
    action_type: row.action_type,
    status: row.status,
    total_amount: totalAmount,
    risk_level: computeRiskLevel(
      row.action_type,
      clampedConfidence,
      totalAmount,
      row.duplicate_warning,
    ),
    created_at: row.created_at,
  };
}

function toActivityResource(row: DashboardActivityRowDto): DashboardActivityResource {
  return {
    id: row.id,
    entity_type: row.entity_type,
    entity_id: row.entity_id,
    event: row.event,
    created_at: row.created_at,
  };
}

export function toDashboardSnapshotResource(
  snapshot: DashboardSnapshotDto,
): DashboardSnapshotResource {
  return {
    range: snapshot.range,
    range_start: snapshot.range_start,
    range_end: snapshot.range_end,
    previous_start: snapshot.previous_start,
    generated_at: snapshot.generated_at,
    metrics: snapshot.metrics,
    pending_drafts: snapshot.pending_drafts.map(toDraftPreviewResource),
    recent_activities: snapshot.recent_activities.map(toActivityResource),
    layout: snapshot.layout,
  };
}
