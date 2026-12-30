import type { BugReportRecord, BugReportResource } from './bug-reports.dto.js';

export function toBugReportResource(row: BugReportRecord): BugReportResource {
  return {
    id: row.id,
    code: row.code,
    title: row.title,
    description: row.description,
    status: row.status,
    request_id: row.request_id,
    github_issue_number: row.github_issue_number,
    github_issue_url: row.github_issue_url,
    error_message: row.error_message,
    synced_at: row.synced_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export function toBugReportsListResource(rows: readonly BugReportRecord[]): {
  readonly items: BugReportResource[];
} {
  return {
    items: rows.map(toBugReportResource),
  };
}
