import { Hono, type MiddlewareHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { AppException } from '../../exceptions/app-exception.js';
import { requireAuth, type AuthVariables } from '../../middleware/auth.js';
import { requireWorkspace, type WorkspaceVariables } from '../../middleware/workspace.js';
import {
  createBugReportsHandlers,
  type BugReportsControllerDeps,
} from './bug-reports.controller.js';
import {
  MAX_BUG_REPORT_BODY_BYTES,
  MAX_BUG_REPORT_SCREENSHOT_BYTES,
} from './bug-reports.dto.js';

export interface BugReportsRouterOptions extends BugReportsControllerDeps {
  readonly authMiddleware?: MiddlewareHandler<{ Variables: AuthVariables }> | undefined;
  readonly workspaceMiddleware?: MiddlewareHandler<{ Variables: WorkspaceVariables }> | undefined;
}

export function createBugReportsRouter(
  options: BugReportsRouterOptions = {},
): Hono<{ Variables: WorkspaceVariables }> {
  const router = new Hono<{ Variables: WorkspaceVariables }>();
  const auth = options.authMiddleware ?? requireAuth;
  const workspace = options.workspaceMiddleware ?? requireWorkspace;
  const handlers = createBugReportsHandlers(options);

  router.use('*', auth);
  router.use('*', workspace);

  router.get('/', handlers.handleListBugReports);
  router.post(
    '/',
    bodyLimit({
      maxSize: MAX_BUG_REPORT_SCREENSHOT_BYTES + 1024 * 1024,
      onError: () => {
        throw new AppException(413, 'Ukuran laporan bug melebihi batas maksimal 6 MB.');
      },
    }),
    handlers.handleCreateBugReport,
  );
  router.get('/:id/screenshot', handlers.handleDownloadBugReportScreenshot);
  router.post('/:id/retry', handlers.handleRetryBugReport);

  return router;
}

export const bugReportsRoute = createBugReportsRouter();
