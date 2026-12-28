import type { Context } from 'hono';
import { successResponse } from '../../helpers/response.js';
import type { WorkspaceVariables } from '../../middleware/workspace.js';
import {
  parseCreateScheduledTaskRequest,
  parseListScheduledTaskRunsQuery,
  parseListScheduledTasksQuery,
  parsePreviewScheduleRequest,
  parseScheduledTaskIdParam,
  parseUpdateScheduledTaskRequest,
} from './scheduled-tasks.request.js';
import {
  toScheduledTaskResource,
  toScheduledTaskRunResource,
  toScheduledTaskRunsListResource,
  toScheduledTasksListResource,
} from './scheduled-tasks.resource.js';
import {
  createScheduledTask,
  deleteScheduledTask,
  getScheduledTaskById,
  listScheduledTaskRuns,
  listScheduledTasks,
  pauseScheduledTask,
  previewSchedule,
  resumeScheduledTask,
  runScheduledTaskNow,
  updateScheduledTask,
} from './scheduled-tasks.service.js';

type ScopedContext = Context<{ Variables: WorkspaceVariables }>;

export async function handleListScheduledTasks(c: ScopedContext): Promise<Response> {
  const userId = c.get('user').id;
  const workspaceId = c.get('workspaceId');
  const query = parseListScheduledTasksQuery(c);
  const rows = await listScheduledTasks(userId, workspaceId, query);
  return successResponse(c, toScheduledTasksListResource(rows));
}

export async function handleGetScheduledTask(c: ScopedContext): Promise<Response> {
  const userId = c.get('user').id;
  const workspaceId = c.get('workspaceId');
  const id = parseScheduledTaskIdParam(c);
  const row = await getScheduledTaskById(id, userId, workspaceId);
  return successResponse(c, toScheduledTaskResource(row));
}

export async function handlePreviewSchedule(c: ScopedContext): Promise<Response> {
  const input = await parsePreviewScheduleRequest(c);
  return successResponse(c, previewSchedule(input));
}

export async function handleCreateScheduledTask(c: ScopedContext): Promise<Response> {
  const userId = c.get('user').id;
  const workspaceId = c.get('workspaceId');
  const input = await parseCreateScheduledTaskRequest(c);
  const created = await createScheduledTask(userId, workspaceId, input);
  return successResponse(c, toScheduledTaskResource(created), 'Jadwal berhasil dibuat.', 201);
}

export async function handleUpdateScheduledTask(c: ScopedContext): Promise<Response> {
  const userId = c.get('user').id;
  const workspaceId = c.get('workspaceId');
  const id = parseScheduledTaskIdParam(c);
  const input = await parseUpdateScheduledTaskRequest(c);
  const updated = await updateScheduledTask(id, userId, workspaceId, input);
  return successResponse(c, toScheduledTaskResource(updated), 'Jadwal berhasil diperbarui.');
}

export async function handleDeleteScheduledTask(c: ScopedContext): Promise<Response> {
  const userId = c.get('user').id;
  const workspaceId = c.get('workspaceId');
  const id = parseScheduledTaskIdParam(c);
  await deleteScheduledTask(id, userId, workspaceId);
  return successResponse(c, null, 'Jadwal berhasil dihapus.');
}

export async function handlePauseScheduledTask(c: ScopedContext): Promise<Response> {
  const userId = c.get('user').id;
  const workspaceId = c.get('workspaceId');
  const id = parseScheduledTaskIdParam(c);
  const updated = await pauseScheduledTask(id, userId, workspaceId);
  return successResponse(c, toScheduledTaskResource(updated), 'Jadwal berhasil dijeda.');
}

export async function handleResumeScheduledTask(c: ScopedContext): Promise<Response> {
  const userId = c.get('user').id;
  const workspaceId = c.get('workspaceId');
  const id = parseScheduledTaskIdParam(c);
  const updated = await resumeScheduledTask(id, userId, workspaceId);
  return successResponse(c, toScheduledTaskResource(updated), 'Jadwal berhasil diaktifkan.');
}

export async function handleRunScheduledTaskNow(c: ScopedContext): Promise<Response> {
  const userId = c.get('user').id;
  const workspaceId = c.get('workspaceId');
  const id = parseScheduledTaskIdParam(c);
  const run = await runScheduledTaskNow(id, userId, workspaceId);
  return successResponse(
    c,
    toScheduledTaskRunResource(run),
    'Eksekusi jadwal dimasukkan ke antrean.',
    202,
  );
}

export async function handleListScheduledTaskRuns(c: ScopedContext): Promise<Response> {
  const userId = c.get('user').id;
  const workspaceId = c.get('workspaceId');
  const id = parseScheduledTaskIdParam(c);
  const query = parseListScheduledTaskRunsQuery(c);
  const page = await listScheduledTaskRuns(id, userId, workspaceId, query);
  return successResponse(c, {
    runs: toScheduledTaskRunsListResource(page.rows),
    total: page.total,
    limit: query.limit,
    offset: query.offset,
  });
}
