import { Hono, type MiddlewareHandler } from 'hono';
import { AppException } from '../../exceptions/app-exception.js';
import { requireAuth, requireAuthStrict, type AuthVariables } from '../../middleware/auth.js';
import { createAutocompleteRateLimiter } from '../chat/chat-autocomplete.service.js';
import {
  handleConnectGoogleWorkspace,
  handleCreateGoogleWorkspaceAuthUrl,
  handleDisconnectGoogleWorkspace,
  handleDownloadGoogleDriveFile,
  handleGetGoogleWorkspaceStatus,
  handleIssueGooglePickerToken,
  handleLinkGoogleDriveFiles,
  handleListGoogleDriveFiles,
  handleTriggerGoogleDriveFileSync,
  handleUnlinkGoogleDriveFile,
  handleUpdateGoogleWorkspaceSettings,
} from './google-workspace.controller.js';

const workspaceMutationLimiter = createAutocompleteRateLimiter(20, 60_000, 2_000);
const rateLimitByUser: MiddlewareHandler<{ Variables: AuthVariables }> = async (c, next) => {
  const user = c.get('user');
  if (!workspaceMutationLimiter.check(`${user.id}:${c.req.path}`)) {
    throw new AppException(429, 'Terlalu banyak permintaan Google Workspace. Coba lagi sebentar.');
  }
  await next();
};

export const googleWorkspaceRoute = new Hono<{ Variables: AuthVariables }>();

googleWorkspaceRoute.get('/', requireAuth, handleGetGoogleWorkspaceStatus);
googleWorkspaceRoute.post('/auth-url', requireAuthStrict, rateLimitByUser, handleCreateGoogleWorkspaceAuthUrl);
googleWorkspaceRoute.post('/connect', requireAuthStrict, rateLimitByUser, handleConnectGoogleWorkspace);
googleWorkspaceRoute.delete('/', requireAuthStrict, rateLimitByUser, handleDisconnectGoogleWorkspace);
googleWorkspaceRoute.patch('/settings', requireAuthStrict, rateLimitByUser, handleUpdateGoogleWorkspaceSettings);
googleWorkspaceRoute.post('/picker-token', requireAuthStrict, rateLimitByUser, handleIssueGooglePickerToken);
googleWorkspaceRoute.get('/files', requireAuth, handleListGoogleDriveFiles);
googleWorkspaceRoute.get('/files/:id/download', requireAuth, rateLimitByUser, handleDownloadGoogleDriveFile);
googleWorkspaceRoute.post('/files/link', requireAuthStrict, rateLimitByUser, handleLinkGoogleDriveFiles);
googleWorkspaceRoute.post('/files/:id/sync', requireAuthStrict, rateLimitByUser, handleTriggerGoogleDriveFileSync);
googleWorkspaceRoute.delete('/files/:id', requireAuthStrict, rateLimitByUser, handleUnlinkGoogleDriveFile);
