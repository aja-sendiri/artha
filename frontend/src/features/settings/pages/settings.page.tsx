import { useQueryState } from 'nuqs';
import { DataTabs, type DataTabItem } from '@/components/custom/data-tabs';
import { PageHeader } from '@/components/custom/page-header';
import { AuditLogSection } from '@/features/settings/components/audit-log-section';
import { GmailSettingsSection } from '@/features/settings/components/gmail-settings-section';
import { NotificationSettingsSection } from '@/features/settings/components/notification-settings-section';
import { ThemeSettingsSection } from '@/features/settings/components/theme-settings-section';
import { WorkspaceSettingsSection } from '@/features/workspaces';
import { createEnumFilterParser } from '@/lib/url-state';

const SETTINGS_TABS = ['workspace', 'email', 'preferences', 'history'] as const;
type SettingsTab = (typeof SETTINGS_TABS)[number];

const settingsTabParser = createEnumFilterParser(SETTINGS_TABS, 'workspace');

const TAB_ITEMS: readonly DataTabItem<SettingsTab>[] = [
  { value: 'workspace', label: 'Workspace' },
  { value: 'email', label: 'Email' },
  { value: 'preferences', label: 'Preferensi' },
  { value: 'history', label: 'Riwayat' },
];

export function SettingsPage() {
  const [tab, setTab] = useQueryState('tab', settingsTabParser);

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <PageHeader
        title="Pengaturan"
        description="Atur workspace, email usaha, dan preferensi anda."
      />
      <DataTabs
        value={tab}
        onValueChange={(next) => void setTab(next)}
        tabs={TAB_ITEMS}
        variant="primary"
        compactMobile
      >
        {tab === 'workspace' ? <WorkspaceSettingsSection /> : null}
        {tab === 'email' ? <GmailSettingsSection /> : null}
        {tab === 'preferences' ? (
          <div className="flex flex-col gap-4">
            <ThemeSettingsSection />
            <NotificationSettingsSection />
          </div>
        ) : null}
        {tab === 'history' ? <AuditLogSection /> : null}
      </DataTabs>
    </div>
  );
}
