import { apiRequest } from '@/lib/api-client';
import {
  isNullData,
  isPreviewScheduleResponse,
  isScheduledTaskResource,
  isScheduledTaskRunResource,
  isScheduledTaskRunsPageResource,
  isScheduledTasksListResource,
  type CreateScheduledTaskPayload,
  type PreviewSchedulePayload,
  type PreviewScheduleResponse,
  type ScheduledTaskResource,
  type ScheduledTaskRunResource,
  type ScheduledTaskRunsPageResource,
  type ScheduledTaskStatus,
  type ScheduledTasksListResource,
  type UpdateScheduledTaskPayload,
} from '@/features/scheduled-tasks/types/schema';

export interface ListScheduledTasksParams {
  readonly workspaceId: string;
  readonly status?: ScheduledTaskStatus;
  readonly signal?: AbortSignal;
}

export async function listScheduledTasks(
  params: ListScheduledTasksParams,
  request: typeof apiRequest = apiRequest,
): Promise<ScheduledTasksListResource> {
  const search = new URLSearchParams();
  if (params.status !== undefined) {
    search.set('status', params.status);
  }
  const qs = search.toString();
  const path = qs !== '' ? `/api/scheduled-tasks?${qs}` : '/api/scheduled-tasks';

  return request(path, isScheduledTasksListResource, {
    method: 'GET',
    workspaceId: params.workspaceId,
    signal: params.signal,
  });
}

export async function createScheduledTask(
  workspaceId: string,
  payload: CreateScheduledTaskPayload,
  request: typeof apiRequest = apiRequest,
): Promise<ScheduledTaskResource> {
  return request('/api/scheduled-tasks', isScheduledTaskResource, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    workspaceId,
  });
}

export async function updateScheduledTask(
  workspaceId: string,
  id: string,
  payload: UpdateScheduledTaskPayload,
  request: typeof apiRequest = apiRequest,
): Promise<ScheduledTaskResource> {
  return request(`/api/scheduled-tasks/${encodeURIComponent(id)}`, isScheduledTaskResource, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    workspaceId,
  });
}

export async function deleteScheduledTask(
  workspaceId: string,
  id: string,
  request: typeof apiRequest = apiRequest,
): Promise<void> {
  await request(`/api/scheduled-tasks/${encodeURIComponent(id)}`, isNullData, {
    method: 'DELETE',
    workspaceId,
  });
}

export async function pauseScheduledTask(
  workspaceId: string,
  id: string,
  request: typeof apiRequest = apiRequest,
): Promise<ScheduledTaskResource> {
  return request(
    `/api/scheduled-tasks/${encodeURIComponent(id)}/pause`,
    isScheduledTaskResource,
    {
      method: 'POST',
      workspaceId,
    },
  );
}

export async function resumeScheduledTask(
  workspaceId: string,
  id: string,
  request: typeof apiRequest = apiRequest,
): Promise<ScheduledTaskResource> {
  return request(
    `/api/scheduled-tasks/${encodeURIComponent(id)}/resume`,
    isScheduledTaskResource,
    {
      method: 'POST',
      workspaceId,
    },
  );
}

export async function runScheduledTaskNow(
  workspaceId: string,
  id: string,
  request: typeof apiRequest = apiRequest,
): Promise<ScheduledTaskRunResource> {
  return request(
    `/api/scheduled-tasks/${encodeURIComponent(id)}/run-now`,
    isScheduledTaskRunResource,
    {
      method: 'POST',
      workspaceId,
    },
  );
}

export async function listScheduledTaskRuns(
  params: {
    readonly workspaceId: string;
    readonly taskId: string;
    readonly limit?: number;
    readonly offset?: number;
    readonly signal?: AbortSignal;
  },
  request: typeof apiRequest = apiRequest,
): Promise<ScheduledTaskRunsPageResource> {
  const search = new URLSearchParams();
  if (params.limit !== undefined) {
    search.set('limit', String(params.limit));
  }
  if (params.offset !== undefined) {
    search.set('offset', String(params.offset));
  }
  const qs = search.toString();
  const basePath = `/api/scheduled-tasks/${encodeURIComponent(params.taskId)}/runs`;
  const path = qs !== '' ? `${basePath}?${qs}` : basePath;

  return request(path, isScheduledTaskRunsPageResource, {
    method: 'GET',
    workspaceId: params.workspaceId,
    signal: params.signal,
  });
}

export async function previewSchedule(
  workspaceId: string,
  payload: PreviewSchedulePayload,
  request: typeof apiRequest = apiRequest,
  signal?: AbortSignal,
): Promise<PreviewScheduleResponse> {
  return request('/api/scheduled-tasks/preview', isPreviewScheduleResponse, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    workspaceId,
    signal,
  });
}
