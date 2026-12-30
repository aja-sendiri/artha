import type { Context } from 'hono';
import { successResponse } from '../../helpers/response.js';
import type { WorkspaceVariables } from '../../middleware/workspace.js';
import type { BugReportsServiceDeps } from './bug-reports.service.js';
import {
  parseCreateBugReportRequest,
  parseListBugReportsQuery,
} from './bug-reports.request.js';
import {
  toBugReportResource,
  toBugReportsListResource,
} from './bug-reports.resource.js';
import { createBugReport, listBugReports } from './bug-reports.service.js';

type ScopedContext = Context<{ Variables: WorkspaceVariables }>;

export interface BugReportsControllerDeps extends BugReportsServiceDeps {}

function resolveRequestId(c: ScopedContext): string {
  const headerId = c.req.header('X-Request-Id');
  if (headerId !== undefined && headerId.trim() !== '') {
    return headerId.trim();
  }
  return crypto.randomUUID();
}

export function createBugReportsHandlers(deps: BugReportsControllerDeps = {}) {
  return {
    async handleListBugReports(c: ScopedContext): Promise<Response> {
      const userId = c.get('user').id;
      const workspaceId = c.get('workspaceId');
      const query = parseListBugReportsQuery(c);
      const rows = await listBugReports(userId, workspaceId, query, deps);
      return successResponse(c, toBugReportsListResource(rows));
    },

    async handleCreateBugReport(c: ScopedContext): Promise<Response> {
      const userId = c.get('user').id;
      const workspaceId = c.get('workspaceId');
      const requestId = resolveRequestId(c);
      c.header('X-Request-Id', requestId);
      const input = await parseCreateBugReportRequest(c, requestId);
      const created = await createBugReport(userId, workspaceId, input, deps);
      return successResponse(c, toBugReportResource(created), 'Laporan bug berhasil dikirim.', 201);
    },
  };
}

const defaultHandlers = createBugReportsHandlers();

export const handleListBugReports = defaultHandlers.handleListBugReports;
export const handleCreateBugReport = defaultHandlers.handleCreateBugReport;
