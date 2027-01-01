import { useCallback, useLayoutEffect, useRef, useState, type ChangeEvent } from 'react';
import { FolderIcon, RefreshCwIcon, UploadIcon } from 'lucide-react';
import { useNavigate } from 'react-router';
import googleDriveIcon from '@/assets/integrations/google-drive.svg';
import { ConfirmActionDialog } from '@/components/custom/confirm-action-dialog';
import { DataTabs, type DataTabItem } from '@/components/custom/data-tabs';
import { ListItemCard, ListStack } from '@/components/custom/list-item-card';
import { PageHeader } from '@/components/custom/page-header';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import { ChatFileDropOverlay } from '@/features/chat/components/chat-file-drop-overlay';
import { useChatFileDrop } from '@/features/chat/hooks/useChatFileDrop';
import type { ContextFileResource } from '@/features/chat/types/schema';
import { CHAT_ACCEPTED_FILE_TYPES } from '@/features/chat/utils/chat-commands';
import {
  FileDetailSheet,
  type SelectedFileDetail,
} from '@/features/files/components/file-detail-sheet';
import { FilesBanners } from '@/features/files/components/files-banners';
import { FilesList } from '@/features/files/components/files-list';
import { FilesPagination } from '@/features/files/components/files-pagination';
import { FilesToolbar } from '@/features/files/components/files-toolbar';
import {
  isFilesPageOutOfRange,
  type FilesTypeFilter,
} from '@/features/files/hooks/files-url-state';
import { useFileActions } from '@/features/files/hooks/useFileActions';
import { useFilesFeed } from '@/features/files/hooks/useFilesFeed';
import { useFilesUrlState } from '@/features/files/hooks/useFilesUrlState';
import { useGoogleDriveFileActions } from '@/features/files/hooks/useGoogleDriveFileActions';
import { useGoogleDriveFiles } from '@/features/files/hooks/useGoogleDriveFiles';
import { useGoogleDrivePicker } from '@/features/files/hooks/useGoogleDrivePicker';
import {
  buildGoogleDriveEditPrompt,
  buildUnifiedFilesView,
} from '@/features/files/utils/unified-files';
import { useWorkspace } from '@/features/workspaces';

const SKELETON_ROWS = [0, 1, 2, 3] as const;

const TYPE_TAB_ITEMS: readonly DataTabItem<FilesTypeFilter>[] = [
  { value: 'all', label: 'Semua' },
  { value: 'xlsx', label: 'XLSX' },
  { value: 'pdf', label: 'PDF' },
  { value: 'image', label: 'Gambar' },
  { value: 'zip', label: 'ZIP' },
  { value: 'chat_text', label: 'Teks' },
];

export function FilesPage() {
  const navigate = useNavigate();
  const { activeWorkspaceId } = useWorkspace();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previousWorkspaceIdRef = useRef<string | null>(activeWorkspaceId);
  const [selectedDetail, setSelectedDetail] = useState<SelectedFileDetail | null>(null);
  const [pendingDelete, setPendingDelete] = useState<ContextFileResource | null>(null);

  const {
    q,
    type,
    status,
    page,
    limit,
    offset,
    hasActiveFilters,
    setSearchQuery,
    setType,
    setStatus,
    setPage,
    setLimit,
    resetFilters,
  } = useFilesUrlState();

  useLayoutEffect(() => {
    const previousWorkspaceId = previousWorkspaceIdRef.current;
    previousWorkspaceIdRef.current = activeWorkspaceId;
    if (previousWorkspaceId !== activeWorkspaceId) {
      setPendingDelete(null);
      setSelectedDetail(null);
    }
    if (
      previousWorkspaceId !== null &&
      activeWorkspaceId !== null &&
      previousWorkspaceId !== activeWorkspaceId &&
      page !== 1
    ) {
      setPage(1);
    }
  }, [activeWorkspaceId, page, setPage]);

  const feed = useFilesFeed({ activeWorkspaceId, type, status, q, limit, offset });
  const actions = useFileActions({ activeWorkspaceId, onMutated: feed.refresh });
  const drive = useGoogleDriveFiles(activeWorkspaceId, {
    onSyncSettled: feed.refresh,
  });

  const handleDriveMutated = useCallback(() => {
    drive.reload();
    feed.refresh();
  }, [drive, feed]);

  const driveActions = useGoogleDriveFileActions({
    activeWorkspaceId,
    onMutated: handleDriveMutated,
  });

  const drivePicker = useGoogleDrivePicker({
    workspaceId: activeWorkspaceId,
    onLinked: handleDriveMutated,
  });

  const handleSelectedFiles = useCallback(
    (files: File[]) => {
      void actions.uploadFiles(files);
    },
    [actions],
  );

  const { isDraggingFiles, dragHandlers } = useChatFileDrop({
    onFiles: handleSelectedFiles,
    disabled: actions.isUploading || activeWorkspaceId === null,
  });

  function handleFileInputChange(event: ChangeEvent<HTMLInputElement>): void {
    const files = event.target.files ? Array.from(event.target.files) : [];
    event.target.value = '';
    if (files.length > 0) {
      void actions.uploadFiles(files);
    }
  }

  function handleConfirmDelete(): void {
    if (pendingDelete === null) return;
    const target = pendingDelete;
    setPendingDelete(null);
    const isLastOnPage = feed.items.length === 1 && page > 1;
    void actions.deleteFile(target).then((deleted) => {
      if (deleted && isLastOnPage) setPage(page - 1);
    });
  }

  const unifiedView = buildUnifiedFilesView({
    contextItems: feed.items,
    contextTotal: feed.total,
    driveFiles: drive.files,
    type,
    status,
    q,
    page,
  });
  const activeSelectedDetail: SelectedFileDetail | null =
    selectedDetail?.kind === 'drive'
      ? {
          kind: 'drive',
          file:
            drive.files.find((item) => item.id === selectedDetail.file.id) ??
            selectedDetail.file,
        }
      : selectedDetail;
  const outOfRange =
    feed.status === 'ready' && isFilesPageOutOfRange(unifiedView.displayTotal, page, limit);
  const tabs: readonly DataTabItem<FilesTypeFilter>[] = TYPE_TAB_ITEMS.map((item) =>
    item.value === type && feed.status === 'ready'
      ? { ...item, count: unifiedView.displayTotal }
      : item,
  );
  const selectedIsBusy =
    activeSelectedDetail?.kind === 'context'
      ? actions.downloadingId === activeSelectedDetail.file.id ||
        actions.deletingId === activeSelectedDetail.file.id
      : activeSelectedDetail?.kind === 'drive'
        ? driveActions.downloadingDriveId === activeSelectedDetail.file.id ||
          driveActions.syncingDriveId === activeSelectedDetail.file.id ||
          driveActions.unlinkingDriveId === activeSelectedDetail.file.id
        : false;

  return (
    <div className="relative flex min-w-0 flex-1 flex-col gap-6" {...dragHandlers}>
      <ChatFileDropOverlay fixed visible={isDraggingFiles} label="Lepas file untuk mengunggah" />
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept={CHAT_ACCEPTED_FILE_TYPES}
        onChange={handleFileInputChange}
        className="hidden"
        aria-hidden="true"
      />

      <PageHeader
        title="Files"
        description="Simpan nota, dokumen, dan lembar kerja agar bisa dibaca Artha AI."
        trailing={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={drivePicker.isOpening || activeWorkspaceId === null}
              onClick={() => void drivePicker.openPicker()}
              className="min-h-11 cursor-pointer disabled:cursor-not-allowed sm:min-h-9"
            >
              <img src={googleDriveIcon} alt="" aria-hidden="true" className="size-4 object-contain" />
              Pilih dari Google Drive
            </Button>
            <Button
              type="button"
              disabled={actions.isUploading || activeWorkspaceId === null}
              onClick={() => fileInputRef.current?.click()}
              className="min-h-11 cursor-pointer disabled:cursor-not-allowed sm:min-h-9"
            >
              <UploadIcon data-icon="inline-start" />
              Unggah file
            </Button>
          </div>
        }
      />

      <FilesBanners
        isUploading={actions.isUploading}
        uploadingCount={actions.uploadingCount}
        actionError={actions.actionError}
        duplicateWarnings={actions.duplicateWarnings}
        onClearActionError={actions.clearActionError}
        onClearDuplicateWarnings={actions.clearDuplicateWarnings}
      />

      {drive.error !== null ? (
        <Alert
          variant="destructive"
          className="flex flex-wrap items-center justify-between gap-3"
        >
          <AlertDescription>{drive.error}</AlertDescription>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={drive.reload}
            className="min-h-11 cursor-pointer sm:min-h-8"
          >
            Coba lagi
          </Button>
        </Alert>
      ) : null}

      <DataTabs value={type} onValueChange={setType} tabs={tabs}>
        <div className="flex min-w-0 flex-1 flex-col gap-4">
          <FilesToolbar
            searchQuery={q}
            onSearchQueryChange={setSearchQuery}
            statusFilter={status}
            onStatusFilterChange={setStatus}
            hasActiveFilters={hasActiveFilters}
            onResetFilters={resetFilters}
          />

          {feed.status === 'loading' ? (
            <ListStack aria-busy="true" aria-label="Memuat daftar file">
              {SKELETON_ROWS.map((index) => (
                <ListItemCard
                  as="div"
                  interactive={false}
                  key={index}
                  className="flex items-center justify-between gap-3 px-4 py-3.5"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <Skeleton className="size-10 shrink-0 rounded-lg motion-reduce:animate-none" />
                    <div className="flex flex-1 flex-col gap-1.5">
                      <Skeleton className="h-4 w-2/5 rounded-sm motion-reduce:animate-none" />
                      <Skeleton className="h-3 w-1/4 rounded-sm motion-reduce:animate-none" />
                    </div>
                  </div>
                  <Skeleton className="h-8 w-20 shrink-0 rounded-md motion-reduce:animate-none" />
                </ListItemCard>
              ))}
            </ListStack>
          ) : feed.status === 'error' ? (
            <Alert variant="destructive">
              <AlertTitle>Gagal memuat daftar file</AlertTitle>
              <AlertDescription className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <span>{feed.errorMessage ?? 'Terjadi kesalahan saat memuat file.'}</span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={feed.retry}
                  className="min-h-11 shrink-0 cursor-pointer sm:min-h-8"
                >
                  <RefreshCwIcon data-icon="inline-start" />
                  Coba lagi
                </Button>
              </AlertDescription>
            </Alert>
          ) : outOfRange ? (
            <Empty className="min-h-64 rounded-xl border border-dashed border-border bg-card py-12">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <FolderIcon />
                </EmptyMedia>
                <EmptyTitle>Halaman tidak ditemukan</EmptyTitle>
                <EmptyDescription>
                  Nomor halaman melebihi jumlah file yang tersedia saat ini.
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setPage(1)}
                  className="min-h-11 cursor-pointer sm:min-h-9"
                >
                  Kembali ke halaman 1
                </Button>
              </EmptyContent>
            </Empty>
          ) : unifiedView.rows.length === 0 ? (
            <Empty className="min-h-64 rounded-xl border border-dashed border-border bg-card py-12">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <FolderIcon />
                </EmptyMedia>
                <EmptyTitle>
                  {hasActiveFilters ? 'File tidak ditemukan' : 'Belum ada file di workspace ini'}
                </EmptyTitle>
                <EmptyDescription>
                  {hasActiveFilters
                    ? 'Tidak ada file yang cocok dengan pencarian atau filter saat ini.'
                    : 'Seret dan lepas file ke halaman ini atau klik Unggah file untuk menambahkan Excel, CSV, PDF, gambar, ZIP, atau teks.'}
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                {hasActiveFilters ? (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={resetFilters}
                    className="min-h-11 cursor-pointer sm:min-h-9"
                  >
                    Reset filter
                  </Button>
                ) : (
                  <Button
                    type="button"
                    disabled={actions.isUploading || activeWorkspaceId === null}
                    onClick={() => fileInputRef.current?.click()}
                    className="min-h-11 cursor-pointer disabled:cursor-not-allowed sm:min-h-9"
                  >
                    <UploadIcon data-icon="inline-start" />
                    Unggah file
                  </Button>
                )}
              </EmptyContent>
            </Empty>
          ) : (
            <div className="flex min-w-0 flex-col gap-4">
              <FilesList
                items={unifiedView.rows}
                downloadingId={actions.downloadingId}
                deletingId={actions.deletingId}
                downloadingDriveId={driveActions.downloadingDriveId}
                syncingDriveId={driveActions.syncingDriveId}
                unlinkingDriveId={driveActions.unlinkingDriveId}
                onSelect={(file) => setSelectedDetail({ kind: 'context', file })}
                onDownload={(file) => {
                  void actions.downloadFile(file);
                }}
                onRequestDelete={setPendingDelete}
                onSelectDrive={(file) => setSelectedDetail({ kind: 'drive', file })}
                onDownloadDrive={(file) => {
                  void driveActions.downloadDriveFile(file);
                }}
                onSyncDrive={(file) => {
                  void driveActions.syncDriveFile(file);
                }}
                onRequestUnlinkDrive={driveActions.setPendingUnlink}
              />
              <FilesPagination
                total={unifiedView.displayTotal}
                page={page}
                limit={limit}
                isBusy={feed.isRefreshing}
                onPageChange={setPage}
                onLimitChange={setLimit}
              />
            </div>
          )}
        </div>
      </DataTabs>

      <FileDetailSheet
        selected={activeSelectedDetail}
        isBusy={selectedIsBusy}
        isDownloadingDrive={
          activeSelectedDetail?.kind === 'drive' &&
          driveActions.downloadingDriveId === activeSelectedDetail.file.id
        }
        isSyncing={
          activeSelectedDetail?.kind === 'drive' &&
          driveActions.syncingDriveId === activeSelectedDetail.file.id
        }
        onOpenChange={(open) => {
          if (!open) setSelectedDetail(null);
        }}
        onDownload={(file) => {
          void actions.downloadFile(file);
        }}
        onRequestDelete={setPendingDelete}
        onDownloadDrive={(file) => {
          void driveActions.downloadDriveFile(file);
        }}
        onEditDriveWithAi={(file) => {
          navigate('/chat', {
            state: { prefillPrompt: buildGoogleDriveEditPrompt(file) },
          });
        }}
        onSyncDrive={(file) => {
          void driveActions.syncDriveFile(file);
        }}
        onRelinkDrive={() => {
          setSelectedDetail(null);
          void drivePicker.openPicker();
        }}
        onRequestUnlinkDrive={driveActions.setPendingUnlink}
      />

      <ConfirmActionDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null);
        }}
        title="Hapus file?"
        description={
          pendingDelete !== null
            ? `File "${pendingDelete.file_name}" akan dihapus permanen dari workspace ini.`
            : ''
        }
        confirmLabel="Hapus"
        cancelLabel="Batal"
        variant="destructive"
        onConfirm={handleConfirmDelete}
      />

      <ConfirmActionDialog
        open={driveActions.pendingUnlink !== null}
        onOpenChange={(open) => {
          if (!open) driveActions.setPendingUnlink(null);
        }}
        title="Lepas tautan file Google Drive?"
        description={
          driveActions.pendingUnlink !== null
            ? `Tautan "${driveActions.pendingUnlink.file_name}" akan dilepas dari workspace ini. File asli di Google Drive tidak dihapus.`
            : ''
        }
        confirmLabel="Lepas tautan"
        cancelLabel="Batal"
        variant="destructive"
        onConfirm={() => void driveActions.confirmUnlinkDriveFile()}
      />
    </div>
  );
}
