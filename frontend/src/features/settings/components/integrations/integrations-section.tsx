import { SearchIcon, XIcon } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router';
import { useQueryState } from 'nuqs';
import { Button } from '@/components/ui/button';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import {
  IntegrationCard,
  type IntegrationConnectionState,
} from '@/features/settings/components/integrations/integration-card';
import { IntegrationDetailSheet } from '@/features/settings/components/integrations/integration-detail-sheet';
import {
  INTEGRATIONS_CATALOG,
  integrationConnectorParser,
  matchesIntegrationSearch,
  resolveLegacyIntegrationConnector,
  type IntegrationCatalogItem,
} from '@/features/settings/components/integrations/integrations-catalog';
import { useIntegrationsStatus } from '@/features/settings/hooks/useIntegrationsStatus';

const SKELETON_CARDS = [0, 1, 2, 3] as const;

export interface IntegrationsSectionProps {
  readonly searchQuery: string;
  readonly onSearchQueryChange: (nextQuery: string, immediate?: boolean) => void;
}

interface ResolvedIntegrationMeta {
  readonly state: IntegrationConnectionState;
  readonly subtitle: string | null;
  readonly lastError: string | null;
  readonly configured: boolean;
  readonly loadError: string | null;
}

export function IntegrationsSection({
  searchQuery,
  onSearchQueryChange,
}: IntegrationsSectionProps) {
  const [searchParams] = useSearchParams();
  const [selectedParam, setSelectedParam] = useQueryState(
    'connector',
    integrationConnectorParser.withOptions({ history: 'push', shallow: true, clearOnDefault: true }),
  );
  const status = useIntegrationsStatus();

  const requestedCalendarsRef = useRef(false);

  useEffect(() => {
    const rawConnector = searchParams.get('connector');
    if (rawConnector === 'webhook-telegram') {
      const target = resolveLegacyIntegrationConnector(rawConnector);
      if (target !== null) {
        void setSelectedParam(target, { history: 'replace' });
      }
    }
  }, [searchParams, setSelectedParam]);

  useEffect(() => {
    if (
      selectedParam === 'google-calendar' &&
      status.calendarStatus?.connected === true &&
      !status.calendarStatus.needs_reconnect &&
      status.calendars.length === 0 &&
      !requestedCalendarsRef.current
    ) {
      requestedCalendarsRef.current = true;
      void status.loadCalendars();
    }
    if (status.calendarStatus?.connected !== true) {
      requestedCalendarsRef.current = false;
    }
  }, [selectedParam, status]);

  function resolveItemMeta(item: IntegrationCatalogItem): ResolvedIntegrationMeta {
    if (item.availability === 'coming_soon') {
      return {
        state: 'coming_soon',
        subtitle: null,
        lastError: null,
        configured: false,
        loadError: null,
      };
    }

    if (item.id === 'gmail') {
      const gmail = status.gmailStatus;
      if (gmail === null) {
        return {
          state: status.gmailError !== null ? 'unavailable' : 'disconnected',
          subtitle: status.gmailError,
          lastError: status.gmailError,
          configured: false,
          loadError: status.gmailError,
        };
      }
      if (gmail.email !== null) {
        return {
          state: gmail.needs_reconnect ? 'needs_reconnect' : 'connected',
          subtitle: gmail.email,
          lastError: gmail.last_sync_error ?? null,
          configured: gmail.available,
          loadError: null,
        };
      }
      return {
        state: gmail.available ? 'disconnected' : 'unavailable',
        subtitle: null,
        lastError: null,
        configured: gmail.available,
        loadError: null,
      };
    }

    if (item.id === 'google-calendar') {
      const calendar = status.calendarStatus;
      if (calendar === null) {
        return {
          state: status.calendarError !== null ? 'unavailable' : 'disconnected',
          subtitle: status.calendarError,
          lastError: status.calendarError,
          configured: false,
          loadError: status.calendarError,
        };
      }
      if (calendar.connected && calendar.email !== null) {
        return {
          state: calendar.needs_reconnect ? 'needs_reconnect' : 'connected',
          subtitle: calendar.email,
          lastError: calendar.last_error,
          configured: calendar.configured,
          loadError: null,
        };
      }
      return {
        state: calendar.configured ? 'disconnected' : 'unavailable',
        subtitle: null,
        lastError: null,
        configured: calendar.configured,
        loadError: null,
      };
    }

    if (item.id === 'telegram') {
      const telegram = status.telegramStatus;
      if (telegram === null) {
        return {
          state: status.telegramError !== null ? 'unavailable' : 'disconnected',
          subtitle: status.telegramError,
          lastError: status.telegramError,
          configured: false,
          loadError: status.telegramError,
        };
      }
      if (telegram.connected) {
        const display =
          telegram.telegram_username !== null
            ? `@${telegram.telegram_username}`
            : (telegram.display_name ?? 'Telegram terhubung');
        return {
          state: telegram.needs_reconnect ? 'needs_reconnect' : 'connected',
          subtitle: display,
          lastError: telegram.last_error,
          configured: telegram.configured,
          loadError: null,
        };
      }
      return {
        state: telegram.configured ? 'disconnected' : 'unavailable',
        subtitle: null,
        lastError: null,
        configured: telegram.configured,
        loadError: null,
      };
    }

    const workspace = status.workspaceStatus;
    if (workspace === null) {
      return {
        state: status.workspaceError !== null ? 'unavailable' : 'disconnected',
        subtitle: status.workspaceError,
        lastError: status.workspaceError,
        configured: false,
        loadError: status.workspaceError,
      };
    }
    if (workspace.connected && workspace.email !== null) {
      return {
        state: workspace.needs_reconnect ? 'needs_reconnect' : 'connected',
        subtitle: workspace.email,
        lastError: workspace.last_error,
        configured: workspace.configured,
        loadError: null,
      };
    }
    return {
      state: workspace.configured ? 'disconnected' : 'unavailable',
      subtitle: null,
      lastError: null,
      configured: workspace.configured,
      loadError: null,
    };
  }

  const filtered = INTEGRATIONS_CATALOG.filter((item) =>
    matchesIntegrationSearch(item, searchQuery),
  );
  const connectedItems = filtered.filter((item) => {
    const meta = resolveItemMeta(item);
    return meta.state === 'connected' || meta.state === 'needs_reconnect';
  });
  const availableItems = filtered.filter((item) => {
    if (item.availability !== 'available') {
      return false;
    }
    const meta = resolveItemMeta(item);
    return meta.state !== 'connected' && meta.state !== 'needs_reconnect';
  });
  const comingSoonItems = filtered.filter((item) => item.availability === 'coming_soon');

  const selectedItem =
    selectedParam === 'none'
      ? null
      : (INTEGRATIONS_CATALOG.find((item) => item.id === selectedParam) ?? null);
  const selectedMeta = selectedItem !== null ? resolveItemMeta(selectedItem) : null;

  function handleSelect(item: IntegrationCatalogItem): void {
    void setSelectedParam(item.id);
    if (
      item.id === 'google-calendar' &&
      status.calendarStatus?.connected === true &&
      !status.calendarStatus.needs_reconnect &&
      status.calendars.length === 0
    ) {
      void status.loadCalendars();
    }
  }

  function handleCloseSheet(open: boolean): void {
    if (!open) {
      void setSelectedParam('none', { history: 'replace' });
    }
  }

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <div className="relative min-w-0 w-full">
        <SearchIcon
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          type="search"
          value={searchQuery}
          onChange={(event) => {
            onSearchQueryChange(event.target.value);
          }}
          placeholder="Cari integrasi..."
          aria-label="Cari integrasi"
          className="min-h-11 pr-11 pl-9 sm:min-h-9 sm:pr-9"
        />
        {searchQuery !== '' ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Hapus pencarian integrasi"
            onClick={() => onSearchQueryChange('', true)}
            className="absolute top-1/2 right-1 size-11 -translate-y-1/2 cursor-pointer text-muted-foreground hover:text-foreground sm:size-7"
          >
            <XIcon className="size-4" aria-hidden="true" />
          </Button>
        ) : null}
      </div>

      {status.loading ? (
        <section aria-busy="true" aria-label="Memuat daftar integrasi" className="flex flex-col gap-3">
          <Skeleton className="h-4 w-28 rounded-sm motion-reduce:animate-none" />
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {SKELETON_CARDS.map((index) => (
              <div
                key={index}
                className="flex min-h-20 items-center gap-3.5 rounded-xl border border-border bg-card p-4"
              >
                <Skeleton className="size-10 shrink-0 rounded-lg motion-reduce:animate-none" />
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <Skeleton className="h-4 w-36 rounded-sm motion-reduce:animate-none" />
                  <Skeleton className="h-3 w-4/5 rounded-sm motion-reduce:animate-none" />
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : filtered.length === 0 ? (
        <Empty className="min-h-64 rounded-xl border border-dashed border-border bg-card py-12">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <SearchIcon className="size-5" aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>Integrasi tidak ditemukan</EmptyTitle>
            <EmptyDescription>
              Tidak ada integrasi yang cocok dengan kata kunci &ldquo;{searchQuery}&rdquo;.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button
              type="button"
              variant="outline"
              onClick={() => onSearchQueryChange('', true)}
              className="min-h-11 cursor-pointer sm:min-h-9"
            >
              Reset pencarian
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <div className="flex flex-col gap-6">
          {connectedItems.length > 0 ? (
            <section aria-label="Integrasi terhubung" className="flex flex-col gap-3">
              <h2 className="text-sm font-medium text-muted-foreground">Terhubung</h2>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {connectedItems.map((item) => {
                  const meta = resolveItemMeta(item);
                  return (
                    <IntegrationCard
                      key={item.id}
                      item={item}
                      state={meta.state}
                      subtitle={meta.subtitle}
                      onSelect={handleSelect}
                    />
                  );
                })}
              </div>
            </section>
          ) : null}

          {availableItems.length > 0 ? (
            <section aria-label="Integrasi tersedia" className="flex flex-col gap-3">
              <h2 className="text-sm font-medium text-muted-foreground">Tersedia</h2>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {availableItems.map((item) => {
                  const meta = resolveItemMeta(item);
                  return (
                    <IntegrationCard
                      key={item.id}
                      item={item}
                      state={meta.state}
                      subtitle={meta.subtitle}
                      onSelect={handleSelect}
                    />
                  );
                })}
              </div>
            </section>
          ) : null}

          {comingSoonItems.length > 0 ? (
            <section aria-label="Integrasi mendatang" className="flex flex-col gap-3">
              <h2 className="text-sm font-medium text-muted-foreground">Segera hadir</h2>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {comingSoonItems.map((item) => (
                  <IntegrationCard
                    key={item.id}
                    item={item}
                    state="coming_soon"
                    onSelect={handleSelect}
                  />
                ))}
              </div>
            </section>
          ) : null}
        </div>
      )}

      <IntegrationDetailSheet
        key={selectedItem?.id ?? 'closed'}
        item={selectedItem}
        state={selectedMeta?.state ?? 'disconnected'}
        subtitle={selectedMeta?.subtitle ?? null}
        lastError={selectedMeta?.lastError ?? null}
        configured={selectedMeta?.configured ?? false}
        loadError={selectedMeta?.loadError ?? null}
        busy={selectedItem !== null && status.busyId === selectedItem.id}
        defaultCalendarId={status.calendarStatus?.default_calendar_id ?? 'primary'}
        calendars={status.calendars}
        calendarsLoading={status.calendarsLoading}
        telegramStatus={status.telegramStatus}
        telegramLink={status.telegramLink}
        onOpenChange={handleCloseSheet}
        onConnect={() => {
          if (selectedItem?.id === 'gmail') {
            status.connectGmail();
          } else if (selectedItem?.id === 'google-workspace') {
            void status.connectWorkspace();
          } else if (selectedItem?.id === 'google-calendar') {
            void status.connectCalendar();
          }
        }}
        onDisconnect={() => {
          if (selectedItem?.id === 'gmail') {
            void status.disconnectGmail();
          } else if (selectedItem?.id === 'google-workspace') {
            void status.disconnectWorkspace();
          } else if (selectedItem?.id === 'google-calendar') {
            void status.disconnectCalendar();
          } else if (selectedItem?.id === 'telegram') {
            void status.disconnectTelegram();
          }
        }}
        onRetry={status.retry}
        onChangeDefaultCalendar={(calendarId) => void status.updateCalendarDefault(calendarId)}
        onRefreshCalendars={() => void status.loadCalendars()}
        onCreateTelegramLink={() => void status.createTelegramLink()}
        onRefreshTelegramStatus={() => void status.refreshTelegramStatus()}
        onToggleTelegramNotifications={(enabled) =>
          void status.toggleTelegramNotifications(enabled)
        }
      />
    </div>
  );
}
