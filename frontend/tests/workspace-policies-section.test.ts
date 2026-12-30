import { beforeEach, describe, expect, mock, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ChatPolicy } from '@/features/chat/types/schema';

let mockPoliciesState: {
  policies: readonly ChatPolicy[];
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
} = {
  policies: [],
  loading: false,
  error: null,
  refresh: async () => {},
};

mock.module('@/features/workspaces', () => ({
  useWorkspace: () => ({
    activeWorkspaceId: '11111111-2222-4333-8444-555555555555',
  }),
}));

mock.module('@/features/chat/hooks/useChatPolicies', () => ({
  useChatPolicies: () => mockPoliciesState,
}));

const { WorkspacePoliciesSection } = await import(
  '@/features/settings/components/workspace-policies-section'
);

const BASE_POLICY = {
  id: '22222222-2222-4333-8444-555555555555',
  workspace_id: '11111111-2222-4333-8444-555555555555',
  user_id: '33333333-2222-4333-8444-555555555555',
  permission: 'always_allow' as const,
  created_at: '2026-12-25T08:00:00.000Z',
  updated_at: '2026-12-28T09:00:00.000Z',
};

describe('WorkspacePoliciesSection', () => {
  beforeEach(() => {
    mockPoliciesState = {
      policies: [],
      loading: false,
      error: null,
      refresh: async () => {},
    };
  });

  test('renders non-Google Workspace policies and hides Google Workspace action types', () => {
    mockPoliciesState = {
      ...mockPoliciesState,
      policies: [
        { ...BASE_POLICY, id: 'p-1', action_type: 'record_sale' },
        { ...BASE_POLICY, id: 'p-2', action_type: 'google_sheet_create' },
        { ...BASE_POLICY, id: 'p-3', action_type: 'google_doc_edit_text' },
      ],
    };

    const html = renderToStaticMarkup(createElement(WorkspacePoliciesSection));
    expect(html).toContain('Izin Otomatis Agen');
    expect(html).toContain('Catat penjualan');
    expect(html).toContain('Selalu izinkan');
    expect(html).toContain('Cabut izin');
    expect(html).not.toContain('google_sheet_create');
    expect(html).not.toContain('Buat Google Sheet');
    expect(html).not.toContain('google_doc_edit_text');
  });

  test('renders empty state when only Google Workspace policies exist', () => {
    mockPoliciesState = {
      ...mockPoliciesState,
      policies: [{ ...BASE_POLICY, id: 'p-gw', action_type: 'google_sheet_append_rows' }],
    };

    const html = renderToStaticMarkup(createElement(WorkspacePoliciesSection));
    expect(html).toContain('Belum ada izin otomatis aktif');
    expect(html).not.toContain('Cabut izin');
  });

  test('renders accessible skeleton while loading', () => {
    mockPoliciesState = {
      ...mockPoliciesState,
      loading: true,
    };

    const html = renderToStaticMarkup(createElement(WorkspacePoliciesSection));
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('Memuat izin otomatis');
  });
});
