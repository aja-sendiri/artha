import { useCallback } from 'react';
import { FolderOpenIcon } from 'lucide-react';
import { debounce, useQueryStates } from 'nuqs';
import { Link } from 'react-router';
import { DataTabs, type DataTabItem } from '@/components/custom/data-tabs';
import { PageHeader } from '@/components/custom/page-header';
import { Button } from '@/components/ui/button';
import { AuditLogSection } from '@/features/settings/components/audit-log-section';
import { integrationConnectorParser } from '@/features/settings/components/integrations/integrations-catalog';
import { IntegrationsSection } from '@/features/settings/components/integrations/integrations-section';
import { NotificationSettingsSection } from '@/features/settings/components/notification-settings-section';
import { ThemeSettingsSection } from '@/features/settings/components/theme-settings-section';
import { WorkspacePoliciesSection } from '@/features/settings/components/workspace-policies-section';
import { WorkspaceSettingsSection } from '@/features/workspaces';
import {
  DEFAULT_LIMIT,
  DEFAULT_PAGE,
  DEFAULT_SEARCH_DEBOUNCE_MS,
  STANDARD_PAGE_LIMITS,
  createEnumFilterParser,
  createLimitParser,
  pageParser,
  searchQueryParser,
  withPageReset,
} from '@/lib/url-state';

const SETTINGS_TABS = ['workspace', 'integrasi', 'email', 'preferences', 'history'] as const;
type SettingsTab = (typeof SETTINGS_TABS)[number];
type VisibleSettingsTab = Exclude<SettingsTab, 'email'>;

const settingsUrlParsers = {
  tab: createEnumFilterParser(SETTINGS_TABS, 'workspace'),
  q: searchQueryParser,
  connector: integrationConnectorParser,
  page: pageParser,
  limit: createLimitParser(STANDARD_PAGE_LIMITS, DEFAULT_LIMIT),
};

const TAB_ITEMS: readonly DataTabItem<VisibleSettingsTab>[] = [
  { value: 'workspace', label: 'Workspace' },
  { value: 'integrasi', label: 'Integrasi' },
  { value: 'preferences', label: 'Preferensi' },
  { value: 'history', label: 'Riwayat' },
];

export function SettingsPage() {
  const [urlState, setUrlState] = useQueryStates(settingsUrlParsers, {
    history: 'replace',
    shallow: true,
    clearOnDefault: true,
  });
  const tab: VisibleSettingsTab = urlState.tab === 'email' ? 'integrasi' : urlState.tab;

  const handleAuditSearchChange = useCallback(
    (nextQuery: string, immediate = false) => {
      const shouldFlush = immediate || nextQuery.trim() === '';
      void setUrlState(withPageReset({ q: nextQuery }), {
        history: 'replace',
        shallow: true,
        limitUrlUpdates: shouldFlush ? undefined : debounce(DEFAULT_SEARCH_DEBOUNCE_MS),
      });
    },
    [setUrlState],
  );

  const handleAuditPageChange = useCallback(
    (nextPage: number) => {
      const normalized = Number.isFinite(nextPage)
        ? Math.max(DEFAULT_PAGE, Math.trunc(nextPage))
        : DEFAULT_PAGE;
      void setUrlState({ page: normalized }, { history: 'replace', shallow: true });
    },
    [setUrlState],
  );

  const handleAuditLimitChange = useCallback(
    (nextLimit: (typeof STANDARD_PAGE_LIMITS)[number]) => {
      void setUrlState(withPageReset({ limit: nextLimit }), {
        history: 'replace',
        shallow: true,
      });
    },
    [setUrlState],
  );

  function handleTabChange(next: VisibleSettingsTab): void {
    void setUrlState({
      tab: next,
      q: '',
      connector: 'none',
      page: DEFAULT_PAGE,
      limit: DEFAULT_LIMIT,
    });
  }

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <PageHeader
        title="Pengaturan"
        description="Atur workspace, integrasi layanan, dan preferensi Anda."
        trailing={
          tab === 'integrasi' ? (
            <Button asChild variant="outline" className="min-h-11 cursor-pointer sm:min-h-9">
              <Link to="/files">
                <FolderOpenIcon data-icon="inline-start" />
                Kelola di Files
              </Link>
            </Button>
          ) : undefined
        }
      />
      <DataTabs
        value={tab}
        onValueChange={handleTabChange}
        tabs={TAB_ITEMS}
        variant="primary"
        compactMobile
      >
        {tab === 'workspace' ? (
          <div className="flex flex-col gap-4">
            <WorkspaceSettingsSection />
            <WorkspacePoliciesSection />
          </div>
        ) : null}
        {tab === 'integrasi' ? (
          <IntegrationsSection
            searchQuery={urlState.q}
            onSearchQueryChange={handleAuditSearchChange}
          />
        ) : null}
        {tab === 'preferences' ? (
          <div className="flex flex-col gap-4">
            <ThemeSettingsSection />
            <NotificationSettingsSection />
          </div>
        ) : null}
        {tab === 'history' ? (
          <AuditLogSection
            searchQuery={urlState.q}
            page={urlState.page}
            limit={urlState.limit}
            onSearchQueryChange={handleAuditSearchChange}
            onPageChange={handleAuditPageChange}
            onLimitChange={handleAuditLimitChange}
          />
        ) : null}
      </DataTabs>
    </div>
  );
}
