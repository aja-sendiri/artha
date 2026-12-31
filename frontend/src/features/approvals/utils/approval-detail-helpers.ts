import type { ActionDraftDetail } from '@/features/approvals/types/schema';
import { resolveCanonicalActionLabel } from '@/features/approvals/utils/approval-formatters';

const AUDIT_EVENT_LABELS: Record<string, string> = {
  approval_edited: 'Draf diedit',
  approval_approved: 'Draf disetujui',
  approval_rejected: 'Draf ditolak',
  approval_retried: 'Eksekusi dijadwalkan ulang',
  approval_executed: 'Aksi berhasil dieksekusi',
  approval_failed: 'Eksekusi gagal',
  email_sent: 'Email terkirim',
  email_skipped: 'Email tidak terkirim',
  email_failed: 'Email gagal terkirim',
  context_file_registered: 'Berkas didaftarkan',
  context_file_uploaded: 'Berkas diunggah',
  context_file_deleted: 'Berkas dihapus',
  approval_deleted: 'Draf dihapus',
  gmail_connected: 'Gmail dihubungkan',
  gmail_disconnected: 'Gmail diputuskan',
  google_workspace_connected: 'Google Workspace dihubungkan',
  google_workspace_disconnected: 'Google Workspace diputuskan',
  google_calendar_connected: 'Google Calendar dihubungkan',
  google_calendar_disconnected: 'Google Calendar diputuskan',
  telegram_connected: 'Telegram dihubungkan',
  telegram_disconnected: 'Telegram diputuskan',
  google_file_linked: 'File Google Drive ditautkan',
  google_file_unlinked: 'Tautan file Google Drive dilepas',
  google_file_synced: 'File Google Drive disinkronkan',
  policy_revoked: 'Izin otomatis dicabut',
  product_created: 'Produk ditambahkan',
  product_updated: 'Produk diedit',
  contact_created: 'Kontak ditambahkan',
  contact_updated: 'Kontak diedit',
  'profile.updated': 'Profil akun diperbarui',
  'auth.logout': 'Keluar dari akun',
};

const DRAFT_FIELD_LABELS: Record<string, string> = {
  title: 'judul',
  summary: 'ringkasan',
  items: 'item',
  total_amount: 'total',
  reference_no: 'no. referensi',
  due_date: 'jatuh tempo',
  message: 'isi pesan',
  email_subject: 'subjek email',
  email_body: 'isi email',
};

export function getSafeSignedFileUrl(rawUrl: string | null | undefined): string | null {
  if (typeof rawUrl !== 'string') {
    return null;
  }
  const trimmed = rawUrl.trim();
  if (trimmed === '') {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    if (parsed.username !== '' || parsed.password !== '') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function formatFileSizeId(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes) || bytes < 0) {
    return 'Ukuran tidak diketahui';
  }
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatAuditEventLabel(
  event: string,
  metadata: Record<string, unknown> = {},
): string {
  if (event === 'approval_approved' && metadata.auto_approved === true) {
    return 'Draf disetujui otomatis';
  }
  return Object.hasOwn(AUDIT_EVENT_LABELS, event)
    ? (AUDIT_EVENT_LABELS[event] ?? event.replace(/_/g, ' '))
    : event.replace(/_/g, ' ');
}

export function extractAuditNote(metadata: Record<string, unknown>): string | null {
  const note = metadata.decision_note;
  if (typeof note === 'string' && note.trim() !== '') {
    return note.trim();
  }
  const reason = metadata.reason;
  if (typeof reason === 'string' && reason.trim() !== '') {
    return reason.trim();
  }
  if (metadata.auto_approved === true) {
    return metadata.mode === 'allow'
      ? 'Tanpa konfirmasi, mode Izinkan sedang aktif'
      : 'Tanpa konfirmasi, jenis aksi ini sudah Anda izinkan';
  }
  if (metadata.permission_scope === 'session') {
    return 'Aksi serupa diizinkan otomatis di percakapan ini';
  }
  if (metadata.permission_scope === 'always') {
    return 'Aksi serupa selalu diizinkan otomatis';
  }
  if (Array.isArray(metadata.changed_fields)) {
    const labels = metadata.changed_fields.flatMap((field) => {
      const key = String(field);
      return Object.hasOwn(DRAFT_FIELD_LABELS, key) ? (DRAFT_FIELD_LABELS[key] ?? []) : [];
    });
    return labels.length === 0 ? null : `Yang diubah: ${labels.join(', ')}`;
  }
  if (typeof metadata.action_type === 'string') {
    return resolveCanonicalActionLabel(metadata.action_type);
  }
  if (typeof metadata.stock_before === 'number' && typeof metadata.stock_after === 'number') {
    const format = new Intl.NumberFormat('id-ID').format;
    return `Stok ${format(metadata.stock_before)} menjadi ${format(metadata.stock_after)}`;
  }
  return typeof metadata.email === 'string' ? metadata.email : null;
}

export function getMissingEmailWarning(draft: ActionDraftDetail): string | null {
  const channel = draft.payload?.channel;
  const sendsEmail =
    draft.action_type === 'purchase_order_draft' ||
    draft.action_type === 'invoice_draft' ||
    (draft.action_type === 'followup_message' &&
      (typeof channel !== 'string' || ['', 'email'].includes(channel.trim().toLowerCase())));
  if (draft.status !== 'pending_review' || !sendsEmail || draft.contact === undefined) {
    return null;
  }
  if (draft.contact === null) {
    return 'Draf ini belum terhubung ke kontak, jadi emailnya tidak akan terkirim. Tambahkan kontaknya di Stok & Kontak, lalu minta Artha membuat draf baru.';
  }
  return (draft.contact.email ?? '').trim() === ''
    ? `Kontak "${draft.contact.name}" belum punya alamat email, jadi emailnya tidak akan terkirim. Isi emailnya di Stok & Kontak sebelum menyetujui.`
    : null;
}
