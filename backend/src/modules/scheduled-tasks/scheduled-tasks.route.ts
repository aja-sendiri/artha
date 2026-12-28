import { Hono } from 'hono';
import { requireAuth } from '../../middleware/auth.js';
import { requireWorkspace, type WorkspaceVariables } from '../../middleware/workspace.js';
import {
  handleCreateScheduledTask,
  handleDeleteScheduledTask,
  handleGetScheduledTask,
  handleListScheduledTaskRuns,
  handleListScheduledTasks,
  handlePauseScheduledTask,
  handlePreviewSchedule,
  handleResumeScheduledTask,
  handleRunScheduledTaskNow,
  handleUpdateScheduledTask,
} from './scheduled-tasks.controller.js';

export const scheduledTasksRoute = new Hono<{ Variables: WorkspaceVariables }>();

scheduledTasksRoute.use('*', requireAuth, requireWorkspace);

scheduledTasksRoute.get('/', handleListScheduledTasks);
scheduledTasksRoute.post('/', handleCreateScheduledTask);
scheduledTasksRoute.post('/preview', handlePreviewSchedule);
scheduledTasksRoute.get('/:id', handleGetScheduledTask);
scheduledTasksRoute.patch('/:id', handleUpdateScheduledTask);
scheduledTasksRoute.delete('/:id', handleDeleteScheduledTask);
scheduledTasksRoute.post('/:id/pause', handlePauseScheduledTask);
scheduledTasksRoute.post('/:id/resume', handleResumeScheduledTask);
scheduledTasksRoute.post('/:id/run-now', handleRunScheduledTaskNow);
scheduledTasksRoute.get('/:id/runs', handleListScheduledTaskRuns);
