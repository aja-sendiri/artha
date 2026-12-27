import { Hono, type MiddlewareHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { AppException } from '../../exceptions/app-exception.js';
import { requireAuth, type AuthVariables } from '../../middleware/auth.js';
import { requireWorkspace, type WorkspaceVariables } from '../../middleware/workspace.js';
import {
  createDashboardHandlers,
  type DashboardControllerDeps,
} from './dashboard.controller.js';
import { MAX_DASHBOARD_LAYOUT_BYTES } from './dashboard.dto.js';

export interface DashboardRouterOptions extends DashboardControllerDeps {
  readonly authMiddleware?: MiddlewareHandler<{ Variables: AuthVariables }> | undefined;
  readonly workspaceMiddleware?: MiddlewareHandler<{ Variables: WorkspaceVariables }> | undefined;
}

export function createDashboardRouter(
  options: DashboardRouterOptions = {},
): Hono<{ Variables: WorkspaceVariables }> {
  const router = new Hono<{ Variables: WorkspaceVariables }>();
  const auth = options.authMiddleware ?? requireAuth;
  const workspace = options.workspaceMiddleware ?? requireWorkspace;
  const handlers = createDashboardHandlers(options);

  router.use('*', auth);
  router.use('*', workspace);

  router.get('/', handlers.handleGetDashboard);
  router.put(
    '/layout',
    bodyLimit({
      maxSize: MAX_DASHBOARD_LAYOUT_BYTES,
      onError: () => {
        throw new AppException(413, 'Ukuran tata letak dashboard melebihi batas maksimal.');
      },
    }),
    handlers.handleUpdateDashboardLayout,
  );

  return router;
}

export const dashboardRoute = createDashboardRouter();
