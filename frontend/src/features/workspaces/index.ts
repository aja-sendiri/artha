export { WorkspaceProvider, type WorkspaceProviderProps } from '@/features/workspaces/hooks/workspace-context';
export { useWorkspace, type WorkspaceContextValue } from '@/features/workspaces/hooks/workspace-context-value';
export {
  WorkspaceIconBadge,
  WorkspaceIconPicker,
} from '@/features/workspaces/components/workspace-icons';
export {
  getWorkspaceIconLabel,
  resolveWorkspaceIcon,
} from '@/features/workspaces/utils/workspace-icon-map';
export { WorkspaceSwitcher } from '@/features/workspaces/components/workspace-switcher';
export {
  CreateWorkspaceDialog,
  type CreateWorkspaceDialogProps,
} from '@/features/workspaces/components/create-workspace-dialog';
export { WorkspaceSettingsSection } from '@/features/workspaces/components/workspace-settings-section';
export {
  DEFAULT_WORKSPACE_ICON,
  WORKSPACE_ICONS,
  type UpdateWorkspacePayload,
  type Workspace,
  type WorkspaceIcon,
} from '@/features/workspaces/types/workspaces.types';
