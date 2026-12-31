import type { ContextSourceType } from '@/features/chat/types/schema';
import {
  GOOGLE_DOC_MIME,
  GOOGLE_SHEET_MIME,
  getGoogleDriveFallbackDownloadName,
} from '@/features/files/utils/unified-files';
import type { GoogleDriveFileResource } from '@/features/files/api/googleWorkspaceFiles';

export const DOCX_MIME =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
export const XLSX_MIME =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export type FileTokenType =
  | 'google-doc'
  | 'google-sheet'
  | 'file-xlsx'
  | 'file-pdf'
  | 'file-image'
  | 'file-zip'
  | 'file-text'
  | 'file';

export function resolveFileTokenTypeFromSource(
  sourceType: ContextSourceType | null | undefined,
): FileTokenType {
  if (sourceType === 'xlsx') return 'file-xlsx';
  if (sourceType === 'pdf') return 'file-pdf';
  if (sourceType === 'image') return 'file-image';
  if (sourceType === 'zip') return 'file-zip';
  if (sourceType === 'chat_text') return 'file-text';
  return 'file';
}

export function resolveFileTokenType(params: {
  readonly fileName?: string | null | undefined;
  readonly mimeType?: string | null | undefined;
  readonly sourceType?: ContextSourceType | null | undefined;
}): FileTokenType {
  const mime = (params.mimeType ?? '').toLowerCase();
  if (mime === GOOGLE_DOC_MIME || mime === DOCX_MIME) {
    return 'google-doc';
  }
  if (mime === GOOGLE_SHEET_MIME) {
    return 'google-sheet';
  }
  const lowerName = (params.fileName ?? '').toLowerCase();
  if (lowerName.endsWith('.docx')) {
    return 'google-doc';
  }
  return resolveFileTokenTypeFromSource(params.sourceType);
}

export function resolveGoogleDriveMentionMeta(driveFile: GoogleDriveFileResource): {
  readonly displayName: string;
  readonly mimeType: string;
  readonly tokenType: 'google-doc' | 'google-sheet';
  readonly serviceLabel: string;
} {
  const isSheet = driveFile.mime_type === GOOGLE_SHEET_MIME;
  return {
    displayName: getGoogleDriveFallbackDownloadName(driveFile),
    mimeType: isSheet ? XLSX_MIME : DOCX_MIME,
    tokenType: isSheet ? 'google-sheet' : 'google-doc',
    serviceLabel: isSheet ? 'Google Sheets' : 'Google Docs',
  };
}
