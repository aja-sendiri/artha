import { Hono, type MiddlewareHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { AppException } from '../../exceptions/app-exception.js';
import { requireAuth, requireAuthStrict, type AuthVariables } from '../../middleware/auth.js';
import { requireWorkspace, type WorkspaceVariables } from '../../middleware/workspace.js';
import {
  createBugReportsHandlers,
  type BugReportsControllerDeps,
} from './bug-reports.controller.js';
import { MAX_BUG_REPORT_SCREENSHOT_BYTES } from './bug-reports.dto.js';

export interface BugReportsRouterOptions extends BugReportsControllerDeps {
  readonly authMiddleware?: MiddlewareHandler<{ Variables: AuthVariables }> | undefined;
  readonly strictAuthMiddleware?: MiddlewareHandler<{ Variables: AuthVariables }> | undefined;
  readonly workspaceMiddleware?: MiddlewareHandler<{ Variables: WorkspaceVariables }> | undefined;
}

export function createBugReportsRouter(
  options: BugReportsRouterOptions = {},
): Hono<{ Variables: WorkspaceVariables }> {
  const router = new Hono<{ Variables: WorkspaceVariables }>();
  const auth = options.authMiddleware ?? requireAuth;
  const strictAuth = options.strictAuthMiddleware ?? options.authMiddleware ?? requireAuthStrict;
  const workspace = options.workspaceMiddleware ?? requireWorkspace;
  const handlers = createBugReportsHandlers(options);

  router.get('/', auth, workspace, handlers.handleListBugReports);
  router.post(
    '/',
    strictAuth,
    workspace,
    bodyLimit({
      maxSize: MAX_BUG_REPORT_SCREENSHOT_BYTES + 1024 * 1024,
      onError: () => {
        throw new AppException(413, 'Ukuran laporan bug melebihi batas maksimal 6 MB.');
      },
    }),
    handlers.handleCreateBugReport,
  );
  router.get('/:id/screenshot', auth, workspace, handlers.handleDownloadBugReportScreenshot);
  router.post('/:id/retry', strictAuth, workspace, handlers.handleRetryBugReport);

  return router;
}

export const bugReportsRoute = createBugReportsRouter();
