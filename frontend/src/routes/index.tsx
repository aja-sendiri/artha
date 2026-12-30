import { Suspense, lazy, type ComponentType } from 'react';
import { Navigate, Route, Routes } from 'react-router';
import { Skeleton } from '@/components/ui/skeleton';
import { getDefaultRoutePath } from '@/config/navigation';
import type { UseApprovalsResult } from '@/features/approvals';
import type { UseNotificationsResult } from '@/features/notifications';

const DashboardPage = lazy(() =>
  import('@/features/dashboard/pages/dashboard.page').then((m) => ({
    default: m.DashboardPage,
  })),
);
const ApprovalsPage = lazy(() =>
  import('@/features/approvals/pages/approvals.page').then((m) => ({
    default: m.ApprovalsPage,
  })),
);
const NotificationsPage = lazy(() =>
  import('@/features/notifications/pages/notifications.page').then((m) => ({
    default: m.NotificationsPage,
  })),
);
const ChatPage = lazy(() =>
  import('@/features/chat/pages/chat.page').then((m) => ({
    default: m.ChatPage,
  })),
);
const ScheduledTasksPage = lazy(() =>
  import('@/features/scheduled-tasks/pages/scheduled-tasks.page').then((m) => ({
    default: m.ScheduledTasksPage,
  })),
);
const FilesPage = lazy(() =>
  import('@/features/files/pages/files.page').then((m) => ({
    default: m.FilesPage,
  })),
);
const InventoryPage = lazy(() =>
  import('@/features/inventory/pages/inventory.page').then((m) => ({
    default: m.InventoryPage,
  })),
);
const SkillsPage = lazy(() =>
  import('@/features/skills/pages/skills.page').then((m) => ({
    default: m.SkillsPage,
  })),
);
const SettingsPage = lazy(() =>
  import('@/features/settings/pages/settings.page').then((m) => ({
    default: m.SettingsPage,
  })),
);
const GmailCallbackPage = lazy(() =>
  import('@/features/settings/pages/gmail-callback.page').then((m) => ({
    default: m.GmailCallbackPage,
  })),
);
const GoogleWorkspaceCallbackPage = lazy(() =>
  import('@/features/settings/pages/google-workspace-callback.page').then((m) => ({
    default: m.GoogleWorkspaceCallbackPage,
  })),
);
const GoogleCalendarCallbackPage = lazy(() =>
  import('@/features/settings/pages/google-calendar-callback.page').then((m) => ({
    default: m.GoogleCalendarCallbackPage,
  })),
);
const BugReportPage = lazy(() =>
  import('@/features/bug-report/pages/bug-report.page').then((m) => ({
    default: m.BugReportPage,
  })),
);

export interface FeatureRouteEntry {
  readonly path: string;
  readonly Component: ComponentType;
}

const FEATURE_ROUTES: readonly FeatureRouteEntry[] = [
  { path: '/scheduled-tasks', Component: ScheduledTasksPage },
  { path: '/files', Component: FilesPage },
  { path: '/inventory', Component: InventoryPage },
  { path: '/skills', Component: SkillsPage },
  { path: '/settings', Component: SettingsPage },
  { path: '/settings/gmail', Component: GmailCallbackPage },
  { path: '/settings/integrations/google', Component: GoogleWorkspaceCallbackPage },
  { path: '/settings/integrations/google-calendar', Component: GoogleCalendarCallbackPage },
  { path: '/bug-report', Component: BugReportPage },
];

function RouteFallback() {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-4" role="status" aria-busy="true">
      <span className="sr-only">Memuat halaman</span>
      <Skeleton className="h-8 w-48 rounded-md motion-reduce:animate-none" />
      <Skeleton className="h-4 w-80 max-w-full rounded-md motion-reduce:animate-none" />
      <Skeleton className="h-40 w-full rounded-xl motion-reduce:animate-none" />
    </div>
  );
}

export interface AppRoutesProps {
  readonly approvals: UseApprovalsResult;
  readonly notifications: UseNotificationsResult;
}

export function AppRoutes({ approvals, notifications }: AppRoutesProps) {
  const defaultPath = getDefaultRoutePath();

  return (
    <Suspense fallback={<RouteFallback />}>
      <Routes>
        <Route
          path="/"
          element={<DashboardPage approvalsPendingCount={approvals.pendingCount} />}
        />
        <Route path="/approvals" element={<ApprovalsPage approvals={approvals} />} />
        <Route
          path="/notifications"
          element={<NotificationsPage notifications={notifications} />}
        />
        <Route
          path="/chat"
          element={<ChatPage onDraftCreated={approvals.refresh} />}
        />
        {FEATURE_ROUTES.map(({ path, Component }) => (
          <Route key={path} path={path} element={<Component />} />
        ))}
        <Route path="*" element={<Navigate to={defaultPath} replace />} />
      </Routes>
    </Suspense>
  );
}
