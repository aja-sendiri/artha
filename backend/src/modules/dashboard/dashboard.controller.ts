import type { Context } from 'hono';
import { successResponse } from '../../helpers/response.js';
import type { WorkspaceVariables } from '../../middleware/workspace.js';
import type { DashboardRepository } from './dashboard.dto.js';
import {
  parseDashboardRangeQuery,
  parseUpdateDashboardLayoutRequest,
} from './dashboard.request.js';
import { toDashboardSnapshotResource } from './dashboard.resource.js';
import {
  defaultDashboardRepository,
  getDashboardSnapshot,
  updateDashboardLayout,
} from './dashboard.service.js';

type WorkspaceAuthedContext = Context<{ Variables: WorkspaceVariables }>;

export interface DashboardControllerDeps {
  readonly repository?: DashboardRepository | undefined;
  readonly now?: (() => Date) | undefined;
}

export function createDashboardHandlers(deps: DashboardControllerDeps = {}) {
  const repository = deps.repository ?? defaultDashboardRepository;
  const nowFn = deps.now ?? (() => new Date());

  return {
    async handleGetDashboard(c: WorkspaceAuthedContext): Promise<Response> {
      const userId = c.get('user').id;
      const workspaceId = c.get('workspaceId');
      const range = parseDashboardRangeQuery(c);
      const snapshot = await getDashboardSnapshot(userId, workspaceId, range, repository, nowFn);
      return successResponse(c, toDashboardSnapshotResource(snapshot));
    },

    async handleUpdateDashboardLayout(c: WorkspaceAuthedContext): Promise<Response> {
      const userId = c.get('user').id;
      const workspaceId = c.get('workspaceId');
      const layout = await parseUpdateDashboardLayoutRequest(c);
      const saved = await updateDashboardLayout(userId, workspaceId, layout, repository);
      return successResponse(c, { layout: saved }, 'Tata letak dashboard disimpan.');
    },
  };
}

const defaultHandlers = createDashboardHandlers();

export const handleGetDashboard = defaultHandlers.handleGetDashboard;
export const handleUpdateDashboardLayout = defaultHandlers.handleUpdateDashboardLayout;
