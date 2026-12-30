import { useMemo, useState } from 'react';
import { RefreshCwIcon, SearchIcon, XIcon } from 'lucide-react';
import { ListItemCard, ListStack } from '@/components/custom/list-item-card';
import { ListPagination } from '@/components/custom/list-pagination';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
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
import { extractAuditNote, formatAuditEventLabel } from '@/features/approvals';
import { AuditLogDetailSheet } from '@/features/settings/components/audit-log-detail-sheet';
import { AuditLogRow } from '@/features/settings/components/audit-log-row';
import { useAuditLogs } from '@/features/settings/hooks/useAuditLogs';
import { resolveAuditLogSubject } from '@/features/settings/utils/audit-log-helpers';
import type { AuditLogs } from '@/features/settings/types/schema';
import { useWorkspace } from '@/features/workspaces';
import {
  STANDARD_PAGE_LIMITS,
  slicePageItems,
  useSyncClampedPage,
} from '@/lib/url-state';

export type AuditLogPageLimit = (typeof STANDARD_PAGE_LIMITS)[number];

export interface AuditLogSectionProps {
  readonly searchQuery: string;
  readonly page: number;
  readonly limit: AuditLogPageLimit;
  readonly onSearchQueryChange: (nextQuery: string, immediate?: boolean) => void;
  readonly onPageChange: (nextPage: number) => void;
  readonly onLimitChange: (nextLimit: AuditLogPageLimit) => void;
}

interface AuditLogListProps extends AuditLogSectionProps {
  readonly workspaceId: string;
}

function AuditLogSkeleton() {
  return (
    <ListStack as="ul" aria-busy="true" aria-label="Memuat audit log">
      {[0, 1, 2, 3].map((index) => (
        <ListItemCard
          as="li"
          interactive={false}
          key={index}
          className="flex items-center justify-between gap-4 px-4 py-3"
        >
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <Skeleton className="size-9 shrink-0 rounded-lg motion-reduce:animate-none" />
            <div className="flex flex-1 flex-col gap-1.5">
              <Skeleton className="h-4 w-2/5 rounded-sm motion-reduce:animate-none" />
              <Skeleton className="h-3 w-28 rounded-sm motion-reduce:animate-none" />
            </div>
          </div>
          <Skeleton className="h-3 w-24 shrink-0 rounded-sm motion-reduce:animate-none" />
        </ListItemCard>
      ))}
    </ListStack>
  );
}

function AuditLogList({
  workspaceId,
  searchQuery,
  page,
  limit,
  onSearchQueryChange,
  onPageChange,
  onLimitChange,
}: AuditLogListProps) {
  const { items, error, retry } = useAuditLogs(workspaceId);
  const [selectedItem, setSelectedItem] = useState<AuditLogs['items'][number] | null>(null);

  const filtered = useMemo(() => {
    const list = items ?? [];
    const query = searchQuery.trim().toLowerCase();
    if (query === '') return list;
    return list.filter((entry) => {
      const label = formatAuditEventLabel(entry.event, entry.metadata);
      const note = extractAuditNote(entry.metadata) ?? '';
      const subject = resolveAuditLogSubject(entry);
      const fileName = typeof entry.metadata.file_name === 'string' ? entry.metadata.file_name : '';
      return `${label} ${subject} ${note} ${fileName}`.toLowerCase().includes(query);
    });
  }, [items, searchQuery]);

  const safePage = useSyncClampedPage({
    page,
    limit,
    total: filtered.length,
    ready: items !== null && error === null,
    onSyncPage: onPageChange,
  });
  const pagedItems = useMemo(
    () => slicePageItems(filtered, safePage, limit),
    [filtered, safePage, limit],
  );

  if (error !== null) {
    return (
      <Alert variant="destructive">
        <AlertTitle>Gagal memuat riwayat</AlertTitle>
        <AlertDescription className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <span>{error}</span>
          <Button
            type="button"
            variant="outline"
            onClick={retry}
            className="min-h-11 cursor-pointer sm:min-h-8"
          >
            <RefreshCwIcon className="size-4" />
            <span>Muat ulang</span>
          </Button>
        </AlertDescription>
      </Alert>
    );
  }

  if (items === null) {
    return <AuditLogSkeleton />;
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="relative w-full">
        <SearchIcon
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          type="search"
          value={searchQuery}
          onChange={(event) => onSearchQueryChange(event.target.value)}
          placeholder="Cari riwayat..."
          aria-label="Cari riwayat aktivitas"
          className="min-h-11 pr-11 pl-9 sm:min-h-9 sm:pr-9"
        />
        {searchQuery !== '' ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Hapus pencarian riwayat"
            onClick={() => onSearchQueryChange('', true)}
            className="absolute top-1/2 right-1 size-11 -translate-y-1/2 cursor-pointer text-muted-foreground hover:text-foreground sm:size-7"
          >
            <XIcon className="size-4" aria-hidden="true" />
          </Button>
        ) : null}
      </div>

      {filtered.length === 0 ? (
        <Empty className="min-h-64 rounded-xl border border-dashed border-border bg-card py-12">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <SearchIcon className="size-5" aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>
              {items.length === 0 ? 'Belum ada aktivitas tercatat' : 'Riwayat tidak ditemukan'}
            </EmptyTitle>
            <EmptyDescription>
              {items.length === 0
                ? 'Aktivitas di workspace ini akan tercatat di sini.'
                : 'Coba kata kunci lain untuk mencari riwayat.'}
            </EmptyDescription>
          </EmptyHeader>
          {items.length > 0 && searchQuery.trim() !== '' ? (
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
          ) : null}
        </Empty>
      ) : (
        <>
          <ListStack as="ul">
            {pagedItems.map((item) => (
              <AuditLogRow key={item.id} item={item} onSelect={setSelectedItem} />
            ))}
          </ListStack>
          <ListPagination
            total={filtered.length}
            page={safePage}
            limit={limit}
            limits={STANDARD_PAGE_LIMITS}
            itemLabel="aktivitas"
            ariaLabel="Navigasi halaman riwayat"
            onPageChange={onPageChange}
            onLimitChange={onLimitChange}
          />
        </>
      )}

      <AuditLogDetailSheet
        item={selectedItem}
        onOpenChange={(open) => {
          if (!open) setSelectedItem(null);
        }}
      />
    </div>
  );
}

export function AuditLogSection(props: AuditLogSectionProps) {
  const { activeWorkspaceId } = useWorkspace();

  return (
    <Card>
      <CardHeader>
        <CardTitle>Audit Log</CardTitle>
        <CardDescription>
          Catatan seluruh aktivitas di workspace aktif, hingga 100 kejadian terbaru. Klik baris
          untuk melihat rincian.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {activeWorkspaceId === null ? (
          <AuditLogSkeleton />
        ) : (
          <AuditLogList key={activeWorkspaceId} workspaceId={activeWorkspaceId} {...props} />
        )}
      </CardContent>
    </Card>
  );
}
