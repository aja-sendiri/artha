import { apiRequest } from '@/lib/api-client';
import {
  isBugReportResource,
  isBugReportScreenshotDownloadResource,
  isBugReportsListResource,
  type BugReportResource,
  type BugReportScreenshotDownloadResource,
  type BugReportsListResource,
  type CreateBugReportPayload,
} from '@/features/bug-report/types/schema';

export interface ListBugReportsParams {
  readonly workspaceId: string;
  readonly limit?: number;
  readonly signal?: AbortSignal;
}

export async function listBugReports(
  params: ListBugReportsParams,
  request: typeof apiRequest = apiRequest,
): Promise<BugReportsListResource> {
  const search = new URLSearchParams();
  if (params.limit !== undefined) {
    search.set('limit', String(params.limit));
  }
  const query = search.toString();
  const path = query !== '' ? `/api/bug-reports?${query}` : '/api/bug-reports';

  return request(path, isBugReportsListResource, {
    method: 'GET',
    workspaceId: params.workspaceId,
    signal: params.signal,
  });
}

export async function createBugReport(
  workspaceId: string,
  payload: CreateBugReportPayload,
  request: typeof apiRequest = apiRequest,
): Promise<BugReportResource> {
  const { screenshot, ...fields } = payload;
  if (screenshot !== undefined && screenshot !== null) {
    const form = new FormData();
    form.append('title', fields.title);
    form.append('description', fields.description);
    form.append('category', fields.category);
    if (fields.page_url !== undefined && fields.page_url !== null) {
      form.append('page_url', fields.page_url);
    }
    if (fields.user_agent !== undefined && fields.user_agent !== null) {
      form.append('user_agent', fields.user_agent);
    }
    form.append('request_id', fields.request_id);
    form.append('screenshot', screenshot);
    return request('/api/bug-reports', isBugReportResource, {
      method: 'POST',
      body: form,
      workspaceId,
    });
  }
  return request('/api/bug-reports', isBugReportResource, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(fields),
    workspaceId,
  });
}

export async function getBugReportScreenshotDownloadUrl(
  workspaceId: string,
  id: string,
  request: typeof apiRequest = apiRequest,
): Promise<BugReportScreenshotDownloadResource> {
  return request(
    `/api/bug-reports/${encodeURIComponent(id)}/screenshot`,
    isBugReportScreenshotDownloadResource,
    { method: 'GET', workspaceId },
  );
}

export async function retryBugReport(
  workspaceId: string,
  id: string,
  request: typeof apiRequest = apiRequest,
): Promise<BugReportResource> {
  return request(`/api/bug-reports/${encodeURIComponent(id)}/retry`, isBugReportResource, {
    method: 'POST',
    workspaceId,
  });
}
