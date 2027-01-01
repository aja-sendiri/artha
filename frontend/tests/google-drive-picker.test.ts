import { describe, expect, test } from 'bun:test';
import {
  SUPPORTED_GOOGLE_DRIVE_MIME_TYPES,
  buildGoogleDrivePicker,
  extractPickedGoogleDriveFiles,
  type GooglePickerBuilder,
  type GooglePickerDocsView,
  type GooglePickerGlobal,
} from '@/features/files/hooks/useGoogleDrivePicker';

interface RecordedView {
  readonly viewId: string;
  mimeTypes?: string;
  includeFolders?: boolean;
  selectFolderEnabled?: boolean;
  parentId?: string;
  ownedByMe?: boolean;
  starred?: boolean;
  mode?: string;
  label?: string;
}

function createFakePickerApi() {
  const views: RecordedView[] = [];
  const features: string[] = [];
  let token = '';
  let developerKey = '';
  let appId = '';
  let title = '';
  let locale = '';
  let visible = false;

  class FakeDocsView implements GooglePickerDocsView {
    private readonly record: RecordedView;

    constructor(viewId: string) {
      this.record = { viewId };
      views.push(this.record);
    }

    setMimeTypes(mimeTypes: string): GooglePickerDocsView {
      this.record.mimeTypes = mimeTypes;
      return this;
    }

    setIncludeFolders(include: boolean): GooglePickerDocsView {
      this.record.includeFolders = include;
      return this;
    }

    setSelectFolderEnabled(enabled: boolean): GooglePickerDocsView {
      this.record.selectFolderEnabled = enabled;
      return this;
    }

    setParent(parentId: string): GooglePickerDocsView {
      this.record.parentId = parentId;
      return this;
    }

    setOwnedByMe(ownedByMe: boolean): GooglePickerDocsView {
      this.record.ownedByMe = ownedByMe;
      return this;
    }

    setStarred(starred: boolean): GooglePickerDocsView {
      this.record.starred = starred;
      return this;
    }

    setMode(mode: string): GooglePickerDocsView {
      this.record.mode = mode;
      return this;
    }

    setLabel(label: string): GooglePickerDocsView {
      this.record.label = label;
      return this;
    }
  }

  class FakePickerBuilder implements GooglePickerBuilder {
    private readonly addedViews: GooglePickerDocsView[] = [];

    addView(view: GooglePickerDocsView): GooglePickerBuilder {
      this.addedViews.push(view);
      return this;
    }

    setOAuthToken(value: string): GooglePickerBuilder {
      token = value;
      return this;
    }

    setDeveloperKey(value: string): GooglePickerBuilder {
      developerKey = value;
      return this;
    }

    setAppId(value: string): GooglePickerBuilder {
      appId = value;
      return this;
    }

    setTitle(value: string): GooglePickerBuilder {
      title = value;
      return this;
    }

    setLocale(value: string): GooglePickerBuilder {
      locale = value;
      return this;
    }

    setCallback(): GooglePickerBuilder {
      return this;
    }

    enableFeature(feature: string): GooglePickerBuilder {
      features.push(feature);
      return this;
    }

    build() {
      expect(this.addedViews).toHaveLength(views.length);
      return {
        setVisible(value: boolean) {
          visible = value;
        },
      };
    }
  }

  const pickerApi: GooglePickerGlobal = {
    Action: { PICKED: 'picked' },
    Feature: { MULTISELECT_ENABLED: 'multiselect' },
    ViewId: { DOCS: 'docs' },
    DocsViewMode: { LIST: 'list', GRID: 'grid' },
    DocsView: FakeDocsView,
    PickerBuilder: FakePickerBuilder,
  };

  return {
    pickerApi,
    views,
    features,
    getState: () => ({ token, developerKey, appId, title, locale, visible }),
  };
}

describe('google drive picker configuration', () => {
  test('organizes picker into recent, rooted my drive, shared, and starred list views', () => {
    const fake = createFakePickerApi();
    const picker = buildGoogleDrivePicker({
      pickerApi: fake.pickerApi,
      accessToken: 'ephemeral-token',
      apiKey: 'api-key',
      appId: '123456',
      onResult: () => undefined,
    });
    picker.setVisible(true);

    expect(fake.views).toEqual([
      {
        viewId: 'docs',
        mimeTypes: SUPPORTED_GOOGLE_DRIVE_MIME_TYPES,
        includeFolders: false,
        selectFolderEnabled: false,
        mode: 'list',
        label: 'Terbaru',
      },
      {
        viewId: 'docs',
        mimeTypes: SUPPORTED_GOOGLE_DRIVE_MIME_TYPES,
        includeFolders: true,
        selectFolderEnabled: false,
        parentId: 'root',
        mode: 'list',
        label: 'Drive Saya',
      },
      {
        viewId: 'docs',
        mimeTypes: SUPPORTED_GOOGLE_DRIVE_MIME_TYPES,
        includeFolders: false,
        selectFolderEnabled: false,
        ownedByMe: false,
        mode: 'list',
        label: 'Dibagikan kepada saya',
      },
      {
        viewId: 'docs',
        mimeTypes: SUPPORTED_GOOGLE_DRIVE_MIME_TYPES,
        includeFolders: false,
        selectFolderEnabled: false,
        starred: true,
        mode: 'list',
        label: 'Berbintang',
      },
    ]);
    expect(fake.features).toEqual(['multiselect']);
    expect(fake.getState()).toEqual({
      token: 'ephemeral-token',
      developerKey: 'api-key',
      appId: '123456',
      title: 'Pilih file Google Drive',
      locale: 'id',
      visible: true,
    });
  });

  test('filters out folders and invalid entries from picked docs', () => {
    const picked = extractPickedGoogleDriveFiles([
      {
        id: 'folder-1',
        name: 'Arsip',
        mimeType: 'application/vnd.google-apps.folder',
      },
      {
        id: '',
        name: 'Kosong',
        mimeType: 'application/vnd.google-apps.document',
      },
      {
        id: 'sheet-1',
        name: 'Laporan Q4',
        mimeType: 'application/vnd.google-apps.spreadsheet',
        url: 'https://docs.google.com/spreadsheets/d/sheet-1',
      },
    ]);

    expect(picked).toEqual([
      {
        external_file_id: 'sheet-1',
        file_name: 'Laporan Q4',
        mime_type: 'application/vnd.google-apps.spreadsheet',
        web_view_link: 'https://docs.google.com/spreadsheets/d/sheet-1',
      },
    ]);
  });
});
