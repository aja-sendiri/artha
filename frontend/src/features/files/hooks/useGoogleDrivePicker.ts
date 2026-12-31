import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  linkGoogleDriveFiles,
  requestGooglePickerToken,
  type LinkGoogleFilePayload,
} from '@/features/files/api/googleWorkspaceFiles';
import { ApiError } from '@/lib/api-client';

const GOOGLE_API_SCRIPT = 'https://apis.google.com/js/api.js';
const GOOGLE_FOLDER_MIME = 'application/vnd.google-apps.folder';

export const SUPPORTED_GOOGLE_DRIVE_MIME_TYPES =
  'application/vnd.google-apps.spreadsheet,application/vnd.google-apps.document';

export interface GooglePickerDoc {
  readonly id?: string;
  readonly name?: string;
  readonly mimeType?: string;
  readonly url?: string;
}

export interface GooglePickerResponse {
  readonly action?: string;
  readonly docs?: readonly GooglePickerDoc[];
}

export interface GooglePickerDocsView {
  setMimeTypes(mimeTypes: string): GooglePickerDocsView;
  setIncludeFolders(include: boolean): GooglePickerDocsView;
  setSelectFolderEnabled?(enabled: boolean): GooglePickerDocsView;
  setParent?(parentId: string): GooglePickerDocsView;
  setOwnedByMe?(ownedByMe: boolean): GooglePickerDocsView;
  setStarred?(starred: boolean): GooglePickerDocsView;
  setMode?(mode: string): GooglePickerDocsView;
  setLabel?(label: string): GooglePickerDocsView;
}

export interface GooglePickerBuilder {
  addView(view: GooglePickerDocsView): GooglePickerBuilder;
  setOAuthToken(token: string): GooglePickerBuilder;
  setDeveloperKey(apiKey: string): GooglePickerBuilder;
  setAppId(appId: string): GooglePickerBuilder;
  setTitle?(title: string): GooglePickerBuilder;
  setLocale?(locale: string): GooglePickerBuilder;
  setCallback(cb: (data: GooglePickerResponse) => void): GooglePickerBuilder;
  enableFeature(feature: string): GooglePickerBuilder;
  build(): { setVisible(visible: boolean): void };
}

export interface GooglePickerGlobal {
  readonly Action: { readonly PICKED: string };
  readonly Feature: { readonly MULTISELECT_ENABLED: string };
  readonly ViewId: { readonly DOCS: string };
  readonly DocsViewMode?: { readonly LIST?: string; readonly GRID?: string };
  readonly DocsView: new (viewId: string) => GooglePickerDocsView;
  readonly PickerBuilder: new () => GooglePickerBuilder;
}

export interface BuildGoogleDrivePickerOptions {
  readonly pickerApi: GooglePickerGlobal;
  readonly accessToken: string;
  readonly apiKey: string;
  readonly appId: string;
  readonly onResult: (data: GooglePickerResponse) => void;
}

function createConfiguredDocsView(
  pickerApi: GooglePickerGlobal,
  options: {
    readonly label: string;
    readonly includeFolders: boolean;
    readonly parentId?: string;
    readonly ownedByMe?: boolean;
    readonly starred?: boolean;
  },
): GooglePickerDocsView {
  const view = new pickerApi.DocsView(pickerApi.ViewId.DOCS);
  view.setMimeTypes(SUPPORTED_GOOGLE_DRIVE_MIME_TYPES);
  view.setIncludeFolders(options.includeFolders);
  if (typeof view.setSelectFolderEnabled === 'function') {
    view.setSelectFolderEnabled(false);
  }
  if (options.parentId !== undefined && typeof view.setParent === 'function') {
    view.setParent(options.parentId);
  }
  if (options.ownedByMe !== undefined && typeof view.setOwnedByMe === 'function') {
    view.setOwnedByMe(options.ownedByMe);
  }
  if (options.starred !== undefined && typeof view.setStarred === 'function') {
    view.setStarred(options.starred);
  }
  const listMode = pickerApi.DocsViewMode?.LIST;
  if (typeof listMode === 'string' && typeof view.setMode === 'function') {
    view.setMode(listMode);
  }
  if (typeof view.setLabel === 'function') {
    view.setLabel(options.label);
  }
  return view;
}

export function buildGoogleDrivePicker({
  pickerApi,
  accessToken,
  apiKey,
  appId,
  onResult,
}: BuildGoogleDrivePickerOptions): { setVisible(visible: boolean): void } {
  const recentView = createConfiguredDocsView(pickerApi, {
    label: 'Terbaru',
    includeFolders: false,
  });
  const myDriveView = createConfiguredDocsView(pickerApi, {
    label: 'Drive Saya',
    includeFolders: true,
    parentId: 'root',
  });
  const sharedWithMeView = createConfiguredDocsView(pickerApi, {
    label: 'Dibagikan kepada saya',
    includeFolders: false,
    ownedByMe: false,
  });
  const starredView = createConfiguredDocsView(pickerApi, {
    label: 'Berbintang',
    includeFolders: false,
    starred: true,
  });

  const builder = new pickerApi.PickerBuilder()
    .addView(recentView)
    .addView(myDriveView)
    .addView(sharedWithMeView)
    .addView(starredView)
    .enableFeature(pickerApi.Feature.MULTISELECT_ENABLED)
    .setOAuthToken(accessToken)
    .setDeveloperKey(apiKey)
    .setAppId(appId)
    .setCallback(onResult);

  if (typeof builder.setLocale === 'function') {
    builder.setLocale('id');
  }
  if (typeof builder.setTitle === 'function') {
    builder.setTitle('Pilih file Google Drive');
  }

  return builder.build();
}

export function extractPickedGoogleDriveFiles(
  docs: readonly GooglePickerDoc[] | undefined,
): LinkGoogleFilePayload[] {
  return (docs ?? [])
    .filter(
      (doc): doc is GooglePickerDoc & { id: string } =>
        typeof doc.id === 'string' &&
        doc.id !== '' &&
        doc.mimeType !== GOOGLE_FOLDER_MIME,
    )
    .map((doc) => ({
      external_file_id: doc.id,
      file_name: doc.name,
      mime_type: doc.mimeType,
      web_view_link: doc.url ?? null,
    }));
}

interface GapiGlobal {
  load(api: string, callback: () => void): void;
}

function getWindowWithGoogle(): Window & {
  gapi?: GapiGlobal;
  google?: { picker?: GooglePickerGlobal };
} {
  return window as Window & {
    gapi?: GapiGlobal;
    google?: { picker?: GooglePickerGlobal };
  };
}

let pickerLoadPromise: Promise<GooglePickerGlobal> | null = null;

function loadGooglePicker(): Promise<GooglePickerGlobal> {
  if (pickerLoadPromise !== null) {
    return pickerLoadPromise;
  }
  pickerLoadPromise = new Promise<GooglePickerGlobal>((resolve, reject) => {
    const win = getWindowWithGoogle();
    const finishLoad = () => {
      if (typeof win.gapi?.load !== 'function') {
        pickerLoadPromise = null;
        reject(new Error('Google Picker gagal dimuat.'));
        return;
      }
      win.gapi.load('picker', () => {
        if (win.google?.picker !== undefined) {
          resolve(win.google.picker);
        } else {
          pickerLoadPromise = null;
          reject(new Error('Google Picker gagal dimuat.'));
        }
      });
    };

    if (win.google?.picker !== undefined) {
      resolve(win.google.picker);
      return;
    }

    if (win.gapi !== undefined) {
      finishLoad();
      return;
    }

    const script = document.createElement('script');
    script.src = GOOGLE_API_SCRIPT;
    script.async = true;
    script.onload = finishLoad;
    script.onerror = () => {
      pickerLoadPromise = null;
      reject(new Error('Gagal memuat skrip Google Picker.'));
    };
    document.head.appendChild(script);
  });
  return pickerLoadPromise;
}

export interface UseGoogleDrivePickerOptions {
  readonly workspaceId: string | null;
  readonly onLinked: () => void;
}

export function useGoogleDrivePicker({ workspaceId, onLinked }: UseGoogleDrivePickerOptions) {
  const [isOpening, setIsOpening] = useState(false);
  const ephemeralTokenRef = useRef<string | null>(null);
  const workspaceIdRef = useRef(workspaceId);
  const onLinkedRef = useRef(onLinked);

  useEffect(() => {
    workspaceIdRef.current = workspaceId;
    onLinkedRef.current = onLinked;
  }, [onLinked, workspaceId]);

  useEffect(() => {
    return () => {
      ephemeralTokenRef.current = null;
    };
  }, []);

  const openPicker = useCallback(async () => {
    if (workspaceId === null) {
      return;
    }
    const apiKey = import.meta.env.VITE_GOOGLE_PICKER_API_KEY?.trim() ?? '';
    const appId = import.meta.env.VITE_GOOGLE_PROJECT_NUMBER?.trim() ?? '';
    if (apiKey === '' || appId === '') {
      toast.error('Google Picker belum dikonfigurasi.', {
        description: 'Isi VITE_GOOGLE_PICKER_API_KEY dan VITE_GOOGLE_PROJECT_NUMBER pada frontend.',
      });
      return;
    }

    setIsOpening(true);
    try {
      const [pickerApi, accessToken] = await Promise.all([
        loadGooglePicker(),
        requestGooglePickerToken(),
      ]);
      ephemeralTokenRef.current = accessToken;

      const picker = buildGoogleDrivePicker({
        pickerApi,
        accessToken,
        apiKey,
        appId,
        onResult: (data) => {
          ephemeralTokenRef.current = null;
          if (data.action !== pickerApi.Action.PICKED) {
            return;
          }
          const picked = extractPickedGoogleDriveFiles(data.docs);
          if (picked.length === 0) {
            return;
          }
          const targetWorkspaceId = workspaceIdRef.current;
          if (targetWorkspaceId === null) {
            return;
          }
          void linkGoogleDriveFiles(targetWorkspaceId, picked)
            .then((linked) => {
              if (workspaceIdRef.current !== targetWorkspaceId) {
                return;
              }
              toast.success(`${linked.length} file Google Drive ditautkan.`, {
                description: 'Snapshot sedang disinkronkan di latar belakang.',
              });
              onLinkedRef.current();
            })
            .catch((err: unknown) => {
              if (workspaceIdRef.current !== targetWorkspaceId) {
                return;
              }
              toast.error(
                err instanceof ApiError ? err.message : 'Gagal menautkan file Google Drive.',
              );
            });
        },
      });

      picker.setVisible(true);
    } catch (err: unknown) {
      ephemeralTokenRef.current = null;
      toast.error(
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'Gagal membuka Google Picker.',
      );
    } finally {
      setIsOpening(false);
    }
  }, [workspaceId]);

  return { isOpening, openPicker };
}
