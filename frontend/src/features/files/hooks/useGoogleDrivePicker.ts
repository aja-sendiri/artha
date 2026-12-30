import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  linkGoogleDriveFiles,
  requestGooglePickerToken,
  type LinkGoogleFilePayload,
} from '@/features/files/api/googleWorkspaceFiles';
import { ApiError } from '@/lib/api-client';

const GOOGLE_API_SCRIPT = 'https://apis.google.com/js/api.js';

interface GooglePickerDoc {
  readonly id?: string;
  readonly name?: string;
  readonly mimeType?: string;
  readonly url?: string;
}

interface GooglePickerResponse {
  readonly action?: string;
  readonly docs?: readonly GooglePickerDoc[];
}

interface GooglePickerBuilder {
  addView(view: unknown): GooglePickerBuilder;
  setOAuthToken(token: string): GooglePickerBuilder;
  setDeveloperKey(apiKey: string): GooglePickerBuilder;
  setAppId(appId: string): GooglePickerBuilder;
  setCallback(cb: (data: GooglePickerResponse) => void): GooglePickerBuilder;
  enableFeature(feature: string): GooglePickerBuilder;
  build(): { setVisible(visible: boolean): void };
}

interface GooglePickerGlobal {
  readonly Action: { readonly PICKED: string };
  readonly Feature: { readonly MULTISELECT_ENABLED: string };
  readonly ViewId: { readonly DOCS: string };
  readonly DocsView: new (viewId: string) => {
    setMimeTypes(mimeTypes: string): unknown;
    setIncludeFolders(include: boolean): unknown;
  };
  readonly PickerBuilder: new () => GooglePickerBuilder;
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

      const view = new pickerApi.DocsView(pickerApi.ViewId.DOCS);
      view.setMimeTypes(
        'application/vnd.google-apps.spreadsheet,application/vnd.google-apps.document',
      );
      view.setIncludeFolders(true);

      const picker = new pickerApi.PickerBuilder()
        .addView(view)
        .enableFeature(pickerApi.Feature.MULTISELECT_ENABLED)
        .setOAuthToken(accessToken)
        .setDeveloperKey(apiKey)
        .setAppId(appId)
        .setCallback((data) => {
          ephemeralTokenRef.current = null;
          if (data.action !== pickerApi.Action.PICKED) {
            return;
          }
          const picked: LinkGoogleFilePayload[] = (data.docs ?? [])
            .filter((doc): doc is GooglePickerDoc & { id: string } => typeof doc.id === 'string' && doc.id !== '')
            .map((doc) => ({
              external_file_id: doc.id,
              file_name: doc.name,
              mime_type: doc.mimeType,
              web_view_link: doc.url ?? null,
            }));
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
        })
        .build();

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
