import { apiRequest } from '@/lib/api-client';
import {
  isBugReportResource,
  isBugReportsListResource,
  type BugReportResource,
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
  return request('/api/bug-reports', isBugReportResource, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    workspaceId,
  });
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
