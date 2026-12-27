import { apiRequest } from '@/lib/api-client';
import {
  isDashboardLayoutResponse,
  isDashboardSnapshot,
  type DashboardLayoutResponse,
  type DashboardLayoutState,
  type DashboardRange,
  type DashboardSnapshot,
} from '@/features/dashboard/types/schema';

export interface GetDashboardParams {
  readonly workspaceId: string;
  readonly range: DashboardRange;
  readonly signal?: AbortSignal;
  readonly silent?: boolean;
}

export interface SaveDashboardLayoutParams {
  readonly workspaceId: string;
  readonly layout: DashboardLayoutState;
}

export function getDashboard(params: GetDashboardParams): Promise<DashboardSnapshot> {
  const query = new URLSearchParams({ range: params.range }).toString();
  return apiRequest<DashboardSnapshot>(`/api/dashboard?${query}`, isDashboardSnapshot, {
    workspaceId: params.workspaceId,
    ...(params.signal !== undefined ? { signal: params.signal } : {}),
    ...(params.silent !== undefined ? { silent: params.silent } : {}),
  });
}

export function saveDashboardLayout(
  params: SaveDashboardLayoutParams,
): Promise<DashboardLayoutResponse> {
  return apiRequest<DashboardLayoutResponse>(
    '/api/dashboard/layout',
    isDashboardLayoutResponse,
    {
      method: 'PUT',
      workspaceId: params.workspaceId,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params.layout),
      silent: true,
    },
  );
}
