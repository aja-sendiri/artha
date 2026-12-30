import type { DashboardRange } from '@/features/dashboard/types/schema';

export const DASHBOARD_RANGE_LABELS: Record<DashboardRange, string> = {
  '24h': '24 jam terakhir',
  '3d': '3 hari terakhir',
  '7d': '7 hari terakhir',
};

export const DASHBOARD_RANGE_SHORT_LABELS: Record<DashboardRange, string> = {
  '24h': '24 jam',
  '3d': '3 hari',
  '7d': '7 hari',
};

const ALLOWED_INTERNAL_PREFIXES = ['/approvals', '/files', '/chat'] as const;

export function isSafeInternalPath(href: string): boolean {
  if (!href.startsWith('/') || href.startsWith('//') || href.includes('://') || href.includes('\\')) {
    return false;
  }
  for (let i = 0; i < href.length; i += 1) {
    const code = href.charCodeAt(i);
    if (code < 32 || code === 127) {
      return false;
    }
  }
  const pathOnly = href.split('?')[0]?.split('#')[0] ?? '';
  return ALLOWED_INTERNAL_PREFIXES.some(
    (prefix) => pathOnly === prefix || pathOnly.startsWith(`${prefix}/`),
  );
}

export interface MetricDeltaDisplay {
  readonly text: string;
  readonly tone: 'positive' | 'negative' | 'neutral';
}

export function formatMetricDelta(
  current: number,
  previous: number,
): MetricDeltaDisplay | null {
  if (current === 0 && previous === 0) {
    return null;
  }
  if (previous === 0) {
    return { text: `+${current} baru`, tone: 'neutral' };
  }
  const percent = Math.round(((current - previous) / previous) * 100);
  if (percent === 0) {
    return { text: '0%', tone: 'neutral' };
  }
  if (percent > 0) {
    return { text: `+${percent}%`, tone: 'positive' };
  }
  return { text: `${percent}%`, tone: 'negative' };
}

export function formatActivityLabel(entityType: string, event: string): string {
  const key = `${entityType}:${event}`;
  switch (key) {
    case 'action_draft:approval_edited':
      return 'Usulan aksi diedit';
    case 'action_draft:approval_approved':
      return 'Usulan aksi disetujui';
    case 'action_draft:approval_rejected':
      return 'Usulan aksi ditolak';
    case 'action_draft:approval_executing':
      return 'Usulan aksi sedang dijalankan';
    case 'action_draft:approval_executed':
      return 'Usulan aksi selesai dijalankan';
    case 'action_draft:approval_failed':
      return 'Usulan aksi gagal dijalankan';
    case 'action_draft:email_sent':
      return 'Email tindak lanjut terkirim';
    case 'action_draft:email_skipped':
      return 'Pengiriman email dilewati';
    case 'action_draft:email_failed':
      return 'Pengiriman email gagal';
    case 'context_file:context_file_registered':
      return 'Berkas baru didaftarkan';
    case 'context_file:context_file_uploaded':
      return 'Berkas baru diunggah';
    case 'context_file:context_file_deleted':
      return 'Berkas dihapus dari pustaka';
    case 'action_draft:approval_retried':
      return 'Usulan aksi dijadwalkan ulang';
    case 'action_draft:approval_deleted':
      return 'Usulan aksi dihapus';
    case 'google_workspace:google_workspace_connected':
      return 'Google Workspace dihubungkan';
    case 'google_workspace:google_workspace_disconnected':
      return 'Google Workspace diputuskan';
    case 'google_drive_file:google_file_linked':
      return 'File Google Drive ditautkan';
    case 'google_drive_file:google_file_unlinked':
      return 'Tautan file Google Drive dilepas';
    case 'google_drive_file:google_file_synced':
      return 'File Google Drive disinkronkan';
    case 'product:product_created':
      return 'Produk ditambahkan';
    case 'product:product_updated':
      return 'Produk diedit';
    case 'contact:contact_created':
      return 'Kontak ditambahkan';
    case 'contact:contact_updated':
      return 'Kontak diedit';
    case 'gmail:gmail_connected':
      return 'Gmail dihubungkan';
    case 'gmail:gmail_disconnected':
      return 'Gmail diputuskan';
    case 'workspace:policy_revoked':
      return 'Izin otomatis dicabut';
    case 'profile:profile.updated':
      return 'Profil akun diperbarui';
    case 'profile:auth.logout':
      return 'Keluar dari sesi akun';
    default:
      return 'Aktivitas workspace diperbarui';
  }
}

export function formatRelativeTimeId(
  isoString: string,
  now: Date = new Date(),
): string {
  const targetMs = Date.parse(isoString);
  if (!Number.isFinite(targetMs)) {
    return '-';
  }
  const diffSeconds = Math.max(0, Math.floor((now.getTime() - targetMs) / 1000));
  if (diffSeconds < 60) {
    return 'Baru saja';
  }
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) {
    return `${diffMinutes} menit lalu`;
  }
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) {
    return `${diffHours} jam lalu`;
  }
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) {
    return `${diffDays} hari lalu`;
  }
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(targetMs));
}
