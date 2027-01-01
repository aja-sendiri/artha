import type {
  BugReportRecord,
  BugReportResource,
  BugReportScreenshotDownloadResource,
} from './bug-reports.dto.js';

export function toBugReportResource(row: BugReportRecord): BugReportResource {
  return {
    id: row.id,
    code: row.code,
    title: row.title,
    description: row.description,
    category: row.category,
    page_url: row.page_url,
    user_agent: row.user_agent,
    status: row.status,
    request_id: row.request_id,
    github_issue_number: row.github_issue_number,
    github_issue_url: row.github_issue_url,
    error_message: row.error_message,
    synced_at: row.synced_at,
    retry_count: row.retry_count,
    screenshot:
      row.screenshot_path !== null &&
      row.screenshot_file_name !== null &&
      row.screenshot_mime_type !== null &&
      row.screenshot_file_size !== null
        ? {
            file_name: row.screenshot_file_name,
            mime_type: row.screenshot_mime_type,
            file_size: row.screenshot_file_size,
          }
        : null,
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

export function toBugReportScreenshotDownloadResource(
  url: string,
  expiresInSeconds: number,
  fileName: string,
): BugReportScreenshotDownloadResource {
  return {
    url,
    expires_in: expiresInSeconds,
    file_name: fileName,
  };
}
