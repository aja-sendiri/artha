import { sanitizeAuditMetadata } from '../approvals/approvals.detail.js';
import type { AuditLogEntryDto } from './audit-logs.dto.js';

export interface AuditLogResource {
  readonly id: string;
  readonly entity_type: string;
  readonly entity_id: string | null;
  readonly draft_title: string | null;
  readonly event: string;
  readonly metadata: Record<string, unknown>;
  readonly created_at: string;
}

export interface AuditLogsListResource {
  readonly items: AuditLogResource[];
}

export function toAuditLogResource(row: AuditLogEntryDto): AuditLogResource {
  return {
    id: row.id,
    entity_type: row.entity_type,
    entity_id: row.entity_id,
    draft_title: row.draft_title,
    event: row.event,
    metadata: sanitizeAuditMetadata(row.metadata),
    created_at: row.created_at,
  };
}

export function toAuditLogsListResource(rows: readonly AuditLogEntryDto[]): AuditLogsListResource {
  return { items: rows.map(toAuditLogResource) };
}
