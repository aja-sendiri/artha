import type { SemanticStatus } from '@/components/custom/status-badge';
import type { ContextFileResource } from '@/features/chat/types/schema';
import type {
  GoogleDriveFileResource,
  GoogleDriveSyncStatus,
} from '@/features/files/api/googleWorkspaceFiles';
import type {
  FilesStatusFilter,
  FilesTypeFilter,
} from '@/features/files/hooks/files-url-state';

export const GOOGLE_SHEET_MIME = 'application/vnd.google-apps.spreadsheet';
export const GOOGLE_DOC_MIME = 'application/vnd.google-apps.document';

export const GOOGLE_DRIVE_SYNC_BADGE: Record<
  GoogleDriveSyncStatus,
  { readonly status: SemanticStatus; readonly label: string }
> = {
  synced: { status: 'completed', label: 'Tersinkron' },
  pending: { status: 'pending', label: 'Menyinkronkan' },
  access_revoked: { status: 'failed', label: 'Akses dicabut' },
  not_found: { status: 'failed', label: 'Tidak ditemukan' },
  error: { status: 'failed', label: 'Gagal sinkron' },
};

export type UnifiedFileRow =
  | { readonly kind: 'context'; readonly file: ContextFileResource }
  | {
      readonly kind: 'drive';
      readonly file: GoogleDriveFileResource;
      readonly snapshot: ContextFileResource | null;
    };

export interface BuildUnifiedFilesViewInput {
  readonly contextItems: readonly ContextFileResource[];
  readonly contextTotal: number;
  readonly driveFiles: readonly GoogleDriveFileResource[];
  readonly type: FilesTypeFilter;
  readonly status: FilesStatusFilter;
  readonly q: string;
  readonly page: number;
}

export interface UnifiedFilesView {
  readonly rows: readonly UnifiedFileRow[];
  readonly displayTotal: number;
}

export function isGoogleSheetFile(file: GoogleDriveFileResource): boolean {
  return file.mime_type === GOOGLE_SHEET_MIME;
}

export function getGoogleDriveTypeLabel(file: GoogleDriveFileResource): string {
  return isGoogleSheetFile(file) ? 'Google Sheets' : 'Google Docs';
}

export function getGoogleDriveDownloadExtension(
  file: GoogleDriveFileResource,
): '.xlsx' | '.docx' {
  return isGoogleSheetFile(file) ? '.xlsx' : '.docx';
}

export function getGoogleDriveFallbackDownloadName(file: GoogleDriveFileResource): string {
  const ext = getGoogleDriveDownloadExtension(file);
  const trimmed = file.file_name.trim() === '' ? 'google-file' : file.file_name.trim();
  return trimmed.toLowerCase().endsWith(ext) ? trimmed : `${trimmed}${ext}`;
}

export function buildGoogleDriveEditPrompt(file: GoogleDriveFileResource): string {
  const typeLabel = getGoogleDriveTypeLabel(file);
  return `Bantu baca dan perbarui ${typeLabel} "${file.file_name}" (ID: ${file.external_file_id}). Usulkan draf perubahannya dulu sebelum dijalankan.`;
}

export function getGoogleDriveDisplayDate(file: GoogleDriveFileResource): string {
  return file.last_synced_at ?? file.created_at;
}

export function matchesDriveTypeFilter(
  file: GoogleDriveFileResource,
  type: FilesTypeFilter,
): boolean {
  if (type === 'all') {
    return true;
  }
  if (type === 'xlsx') {
    return file.mime_type === GOOGLE_SHEET_MIME;
  }
  if (type === 'chat_text') {
    return file.mime_type === GOOGLE_DOC_MIME;
  }
  return false;
}

export function matchesDriveStatusFilter(
  file: GoogleDriveFileResource,
  status: FilesStatusFilter,
): boolean {
  if (status === 'all') {
    return true;
  }
  if (status === 'pending') {
    return file.sync_status === 'pending';
  }
  if (status === 'completed') {
    return file.sync_status === 'synced';
  }
  if (status === 'failed') {
    return (
      file.sync_status === 'error' ||
      file.sync_status === 'access_revoked' ||
      file.sync_status === 'not_found'
    );
  }
  return false;
}

export function matchesDriveSearchQuery(
  file: GoogleDriveFileResource,
  query: string,
): boolean {
  const normalized = query.trim().toLowerCase();
  if (normalized === '') {
    return true;
  }
  return file.file_name.toLowerCase().includes(normalized);
}

function getRowTimestamp(row: UnifiedFileRow): number {
  const iso =
    row.kind === 'context' ? row.file.created_at : getGoogleDriveDisplayDate(row.file);
  const parsed = Date.parse(iso);
  return Number.isNaN(parsed) ? 0 : parsed;
}

export function buildUnifiedFilesView({
  contextItems,
  contextTotal,
  driveFiles,
  type,
  status,
  q,
  page,
}: BuildUnifiedFilesViewInput): UnifiedFilesView {
  const driveByContextId = new Map<string, GoogleDriveFileResource>();
  for (const driveFile of driveFiles) {
    if (driveFile.context_file_id !== null) {
      driveByContextId.set(driveFile.context_file_id, driveFile);
    }
  }

  const contextById = new Map<string, ContextFileResource>();
  for (const item of contextItems) {
    contextById.set(item.id, item);
  }

  const matchingDriveFiles = driveFiles.filter(
    (file) =>
      matchesDriveTypeFilter(file, type) &&
      matchesDriveStatusFilter(file, status) &&
      matchesDriveSearchQuery(file, q),
  );
  const matchingDriveIds = new Set(matchingDriveFiles.map((file) => file.id));

  const includedDriveIds = new Set<string>();
  const rows: UnifiedFileRow[] = [];

  for (const item of contextItems) {
    const linkedDrive = driveByContextId.get(item.id);
    if (linkedDrive !== undefined) {
      if (matchingDriveIds.has(linkedDrive.id) && !includedDriveIds.has(linkedDrive.id)) {
        includedDriveIds.add(linkedDrive.id);
        rows.push({ kind: 'drive', file: linkedDrive, snapshot: item });
      }
      continue;
    }
    rows.push({ kind: 'context', file: item });
  }

  if (page === 1) {
    for (const driveFile of matchingDriveFiles) {
      if (includedDriveIds.has(driveFile.id)) {
        continue;
      }
      includedDriveIds.add(driveFile.id);
      const snapshot =
        driveFile.context_file_id !== null
          ? (contextById.get(driveFile.context_file_id) ?? null)
          : null;
      rows.push({ kind: 'drive', file: driveFile, snapshot });
    }
  }

  rows.sort((left, right) => getRowTimestamp(right) - getRowTimestamp(left));

  const unlinkedMatchingCount = matchingDriveFiles.filter(
    (file) => file.context_file_id === null,
  ).length;
  const displayTotal = Math.max(contextTotal + unlinkedMatchingCount, rows.length);

  return { rows, displayTotal };
}
