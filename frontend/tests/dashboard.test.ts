import { describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { DashboardActivityFeed } from '@/features/dashboard/components/dashboard-activity-feed';
import { DashboardDraftList } from '@/features/dashboard/components/dashboard-draft-list';
import { DashboardKpiCard } from '@/features/dashboard/components/dashboard-kpi-card';
import { DashboardMobileView } from '@/features/dashboard/components/dashboard-mobile-view';
import { DashboardQuickActions } from '@/features/dashboard/components/dashboard-quick-actions';
import {
  DashboardErrorAlert,
  DashboardLoadingSkeleton,
} from '@/features/dashboard/components/dashboard-states';
import { DashboardToolbar } from '@/features/dashboard/components/dashboard-toolbar';
import {
  DASHBOARD_WIDGET_IDS,
  isDashboardLayoutResponse,
  isDashboardSnapshot,
  type DashboardSnapshot,
} from '@/features/dashboard/types/schema';
import {
  formatActivityLabel,
  formatMetricDelta,
  formatRelativeTimeId,
  isSafeInternalPath,
} from '@/features/dashboard/utils/dashboard-formatters';
import {
  DEFAULT_DASHBOARD_LAYOUT_STATE,
  areLayoutsEqual,
  getWidgetConstraints,
  resolveDashboardLayoutState,
  toggleWidgetVisibility,
  waterflowCompactor,
} from '@/features/dashboard/utils/dashboard-layout';

const SAMPLE_SNAPSHOT: DashboardSnapshot = {
  range: '24h',
  range_start: '2026-12-26T08:00:00.000Z',
  range_end: '2026-12-27T08:00:00.000Z',
  previous_start: '2026-12-25T08:00:00.000Z',
  generated_at: '2026-12-27T08:00:00.000Z',
  metrics: {
    pending: {
      total: 3,
      current: 2,
      previous: 1,
      series: [
        { timestamp: '2026-12-26T08:00:00.000Z', label: '15.00', value: 1 },
        { timestamp: '2026-12-27T08:00:00.000Z', label: '16.00', value: 1 },
      ],
      breakdown: [
        {
          key: 'purchase_order_draft',
          label: 'Draf pesanan (PO)',
          count: 2,
          href: '/approvals?status=pending_review&type=purchase_order_draft',
        },
      ],
    },
    executed: {
      total: 5,
      current: 4,
      previous: 2,
      series: [{ timestamp: '2026-12-27T08:00:00.000Z', label: '16.00', value: 4 }],
      breakdown: [],
    },
    files: {
      total: 8,
      current: 2,
      previous: 0,
      series: [{ timestamp: '2026-12-27T08:00:00.000Z', label: '16.00', value: 2 }],
      breakdown: [{ key: 'pdf', label: 'Dokumen PDF', count: 2, href: '/files' }],
    },
    chats: {
      total: 12,
      current: 0,
      previous: 0,
      series: [{ timestamp: '2026-12-27T08:00:00.000Z', label: '16.00', value: 0 }],
      breakdown: [],
    },
  },
  pending_drafts: [
    {
      id: '55555555-5555-4555-8555-555555555555',
      title: 'Draf PO Kopi Arabika',
      action_type: 'purchase_order_draft',
      status: 'pending_review',
      total_amount: 2_500_000,
      risk_level: 'medium',
      created_at: '2026-12-27T07:50:00.000Z',
    },
  ],
  recent_activities: [
    {
      id: '66666666-6666-4666-8666-666666666666',
      entity_type: 'action_draft',
      entity_id: '55555555-5555-4555-8555-555555555555',
      event: 'approval_executed',
      created_at: '2026-12-27T07:30:00.000Z',
    },
  ],
  layout: null,
};

function renderWithRouter(node: ReturnType<typeof createElement>): string {
  return renderToStaticMarkup(createElement(MemoryRouter, null, node));
}

describe('dashboard schema & guards', () => {
  test('accepts valid snapshot and enforces 4-col/2-col constrained layout rules', () => {
    expect(isDashboardSnapshot(SAMPLE_SNAPSHOT)).toBe(true);
    expect(isDashboardSnapshot({ ...SAMPLE_SNAPSHOT, range: '90d' })).toBe(false);
    expect(isDashboardSnapshot({ ...SAMPLE_SNAPSHOT, pending_drafts: 'bad' })).toBe(false);
    expect(isDashboardLayoutResponse({ layout: DEFAULT_DASHBOARD_LAYOUT_STATE })).toBe(true);
    expect(
      isDashboardLayoutResponse({
        layout: {
          lg: [{ i: 'kpi-pending', x: 0, y: 0, w: 3, h: 1 }],
          md: [],
          hidden: [],
        },
      }),
    ).toBe(false);
    expect(
      isDashboardLayoutResponse({
        layout: {
          lg: [{ i: 'quick-actions', x: 0, y: 1, w: 2, h: 1 }],
          md: [],
          hidden: [],
        },
      }),
    ).toBe(false);
    expect(
      isDashboardLayoutResponse({
        layout: {
          lg: [
            { i: 'kpi-pending', x: 0, y: 0, w: 1, h: 1 },
            { i: 'kpi-pending', x: 1, y: 0, w: 1, h: 1 },
          ],
          md: [],
          hidden: [],
        },
      }),
    ).toBe(false);
    expect(isSafeInternalPath('/approvals?status=pending_review')).toBe(true);
    expect(isSafeInternalPath('/\\evil.com')).toBe(false);
    expect(isSafeInternalPath('/approvals\nheader')).toBe(false);
    expect(isSafeInternalPath('/settings/gmail')).toBe(false);
  });
});

describe('dashboard layout helpers', () => {
  test('constrains 4-col lg, 2-col md, unresizable quick-actions, and compares equality', () => {
    expect(getWidgetConstraints('kpi-pending', 'lg')).toEqual({
      minW: 1,
      maxW: 2,
      minH: 2,
      maxH: 4,
      isResizable: true,
    });
    expect(getWidgetConstraints('quick-actions', 'lg')).toEqual({
      minW: 4,
      maxW: 4,
      minH: 1,
      maxH: 1,
      isResizable: false,
    });
    expect(getWidgetConstraints('quick-actions', 'md')).toEqual({
      minW: 2,
      maxW: 2,
      minH: 1,
      maxH: 1,
      isResizable: false,
    });

    const resolved = resolveDashboardLayoutState({
      lg: [{ i: 'kpi-pending', x: 2, y: 0, w: 2, h: 2 }],
      md: [],
      hidden: ['recent-activity'],
    });
    expect(resolved.lg.length).toBe(DASHBOARD_WIDGET_IDS.length);
    const pendingItem = resolved.lg.find((item) => item.i === 'kpi-pending');
    expect(pendingItem).toMatchObject({ x: 2, y: 0, w: 2, h: 2 });
    expect(resolved.hidden).toEqual(['recent-activity']);
    expect(areLayoutsEqual(resolved, resolveDashboardLayoutState(resolved))).toBe(true);

    const afterShow = toggleWidgetVisibility(resolved, 'recent-activity', true);
    expect(afterShow.hidden).toEqual([]);
    expect(areLayoutsEqual(resolved, afterShow)).toBe(false);
    const afterHide = toggleWidgetVisibility(afterShow, 'kpi-files', false);
    expect(afterHide.hidden).toEqual(['kpi-files']);
  });

  test('waterflowCompactor flows bottom-right items tightly to top-left without gaps', () => {
    const compacted = waterflowCompactor.compact(
      [
        { i: '1', x: 0, y: 0, w: 1, h: 2 },
        { i: '2', x: 1, y: 0, w: 1, h: 2 },
        { i: '3', x: 3, y: 8, w: 1, h: 2 },
        { i: '4', x: 1, y: 2, w: 1, h: 2 },
      ],
      4,
    );
    expect(compacted.map((item) => ({ i: item.i, x: item.x, y: item.y }))).toEqual([
      { i: '1', x: 0, y: 0 },
      { i: '2', x: 1, y: 0 },
      { i: '3', x: 2, y: 0 },
      { i: '4', x: 0, y: 2 },
    ]);

    const swapped = waterflowCompactor.compact(
      [
        { i: '1', x: 0, y: 0, w: 1, h: 2 },
        { i: '2', x: 1, y: 0, w: 1, h: 2 },
        { i: '4', x: 0, y: 2, w: 1, h: 2 },
        { i: '3', x: 1, y: 2, w: 1, h: 2 },
      ],
      4,
    );
    expect(swapped.map((item) => ({ i: item.i, x: item.x, y: item.y }))).toEqual([
      { i: '1', x: 0, y: 0 },
      { i: '2', x: 1, y: 0 },
      { i: '4', x: 0, y: 2 },
      { i: '3', x: 1, y: 2 },
    ]);
  });
});

describe('dashboard formatters', () => {
  test('computes honest metric deltas without fake percentages', () => {
    expect(formatMetricDelta(4, 2)).toEqual({ text: '+100%', tone: 'positive' });
    expect(formatMetricDelta(1, 2)).toEqual({ text: '-50%', tone: 'negative' });
    expect(formatMetricDelta(2, 0)).toEqual({ text: '+2 baru', tone: 'neutral' });
    expect(formatMetricDelta(0, 0)).toBeNull();
  });

  test('formats real backend audit event labels and relative timestamps cleanly in Bahasa Indonesia', () => {
    expect(formatActivityLabel('action_draft', 'approval_executed')).toBe(
      'Usulan aksi selesai dijalankan',
    );
    expect(formatActivityLabel('action_draft', 'approval_approved')).toBe('Usulan aksi disetujui');
    expect(formatActivityLabel('action_draft', 'email_sent')).toBe('Email tindak lanjut terkirim');
    expect(formatActivityLabel('action_draft', 'email_failed')).toBe('Pengiriman email gagal');
    expect(formatActivityLabel('context_file', 'context_file_uploaded')).toBe(
      'Berkas baru diunggah',
    );
    expect(formatActivityLabel('context_file', 'context_file_deleted')).toBe(
      'Berkas dihapus dari pustaka',
    );
    expect(formatActivityLabel('profile', 'profile.updated')).toBe('Profil akun diperbarui');
    expect(formatActivityLabel('profile', 'auth.logout')).toBe('Keluar dari sesi akun');
    expect(formatActivityLabel('unknown_entity', 'custom')).toBe('Aktivitas workspace diperbarui');
    expect(
      formatRelativeTimeId('2026-12-27T07:50:00.000Z', new Date('2026-12-27T08:00:00.000Z')),
    ).toBe('10 menit lalu');
  });
});

describe('dashboard components', () => {
  test('renders clickable KPI card without expand icon, demo copy, or confidence copy', () => {
    const html = renderWithRouter(
      createElement(DashboardKpiCard, {
        widgetId: 'kpi-pending',
        title: 'Menunggu Persetujuan',
        metric: SAMPLE_SNAPSHOT.metrics.pending,
        valueMode: 'total',
        tone: 'terracotta',
        range: '24h',
        onOpenDetail: () => {},
        onRefresh: () => {},
        onRangeChange: () => {},
        onHideWidget: () => {},
      }),
    );
    expect(html).toContain('Menunggu Persetujuan');
    expect(html).toContain('role="button"');
    expect(html).toContain('aria-label="Lihat detail Menunggu Persetujuan"');
    expect(html).not.toContain('Perbesar grafik');
    expect(html).toContain('3');
    expect(html).toContain('+100%');
    expect(html).not.toContain('Data Demo');
    expect(html).not.toContain('Keyakinan');
    expect(html).not.toContain('—');

    const loadingHtml = renderWithRouter(
      createElement(DashboardKpiCard, {
        widgetId: 'kpi-pending',
        title: 'Menunggu Persetujuan',
        metric: SAMPLE_SNAPSHOT.metrics.pending,
        valueMode: 'total',
        tone: 'terracotta',
        range: '24h',
        isLoadingData: true,
        onOpenDetail: () => {},
      }),
    );
    expect(loadingHtml).toContain('Menunggu Persetujuan');
    expect(loadingHtml).toContain('data-slot="skeleton"');
    expect(loadingHtml).not.toContain('+100%');
  });

  test('renders toolbar without Ringkasan label, widget counter, or Reset tata letak button', () => {
    const toolbarHtml = renderToStaticMarkup(
      createElement(DashboardToolbar, {
        range: '24h',
        hiddenIds: ['recent-activity'],
        isRefreshing: false,
        isDisabled: false,
        manageOpen: false,
        onManageOpenChange: () => {},
        onRangeChange: () => {},
        onToggleWidget: () => {},
        onRefresh: () => {},
      }),
    );
    expect(toolbarHtml).toContain('24 jam terakhir');
    expect(toolbarHtml).not.toContain('Ringkasan');
    expect(toolbarHtml).not.toContain('6/7 widget');
    expect(toolbarHtml).not.toContain('Reset tata letak');
  });

  test('renders draft list with real links and calm empty state', () => {
    const filledHtml = renderWithRouter(
      createElement(DashboardDraftList, {
        items: SAMPLE_SNAPSHOT.pending_drafts,
        onHideWidget: () => {},
      }),
    );
    expect(filledHtml).toContain('Draf PO Kopi Arabika');
    expect(filledHtml).toContain('/approvals?draft=55555555-5555-4555-8555-555555555555');
    expect(filledHtml).toContain('Draf pesanan (PO)');
    expect(filledHtml).not.toContain('Keyakinan');

    const emptyHtml = renderWithRouter(
      createElement(DashboardDraftList, {
        items: [],
        onHideWidget: () => {},
      }),
    );
    expect(emptyHtml).toContain('Semua usulan sudah ditinjau');
  });

  test('renders activity feed, quick actions, states, and mobile view safely', () => {
    const activityHtml = renderWithRouter(
      createElement(DashboardActivityFeed, {
        items: SAMPLE_SNAPSHOT.recent_activities,
        now: new Date('2026-12-27T08:00:00.000Z'),
        onHideWidget: () => {},
      }),
    );
    expect(activityHtml).toContain('Usulan aksi selesai dijalankan');
    expect(activityHtml).toContain('30 menit lalu');

    const quickHtml = renderWithRouter(
      createElement(DashboardQuickActions, {
        onHideWidget: () => {},
      }),
    );
    expect(quickHtml).toContain('/chat');
    expect(quickHtml).toContain('/files');
    expect(quickHtml).toContain('/approvals');

    const mobileHtml = renderWithRouter(
      createElement(DashboardMobileView, {
        snapshot: SAMPLE_SNAPSHOT,
        range: '24h',
        onRangeChange: () => {},
        onRefresh: () => {},
        onOpenDetail: () => {},
      }),
    );
    expect(mobileHtml).toContain('Menunggu Persetujuan');
    expect(mobileHtml).toContain('min-h-11');
    expect(mobileHtml).toContain('size-11');
    expect(mobileHtml).not.toContain('react-resizable-handle');
    expect(mobileHtml).not.toContain('Data Demo');

    const skeletonHtml = renderWithRouter(createElement(DashboardLoadingSkeleton));
    expect(skeletonHtml).toContain('aria-busy="true"');
    expect(skeletonHtml).toContain('data-slot="skeleton"');
    expect(skeletonHtml).not.toContain('Menunggu Persetujuan');
    expect(skeletonHtml).not.toContain('Aksi Cepat');
    expect(skeletonHtml).not.toContain('Perlu Persetujuan');
    expect(skeletonHtml).not.toContain('Aktivitas Terbaru');

    const errorHtml = renderToStaticMarkup(
      createElement(DashboardErrorAlert, {
        message: 'Gagal memuat ringkasan dashboard.',
        onRetry: () => {},
      }),
    );
    expect(errorHtml).toContain('text-destructive-soft-foreground');
    expect(errorHtml).toContain('Coba lagi');
  });
});
