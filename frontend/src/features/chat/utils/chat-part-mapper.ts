import {
  extractDraftIdFromSummary,
  type ChatDraftStatusSnapshot,
  type ChatDraftSummary,
  type ChatTraceStep,
  type ToolCallResource,
} from '@/features/chat/types/schema';

interface ToolLabelEntry {
  readonly running: string;
  readonly completed: string;
  readonly failed: string;
}

const TOOL_LABELS: Record<string, ToolLabelEntry> = {
  read_products: {
    running: 'Memeriksa daftar produk & stok',
    completed: 'Daftar produk diperiksa',
    failed: 'Gagal memeriksa daftar produk',
  },
  read_contacts: {
    running: 'Memeriksa data kontak pemasok & pelanggan',
    completed: 'Data kontak diperiksa',
    failed: 'Gagal memeriksa data kontak',
  },
  read_approvals_history: {
    running: 'Meninjau riwayat draf persetujuan',
    completed: 'Riwayat persetujuan diperiksa',
    failed: 'Gagal meninjau riwayat persetujuan',
  },
  create_action_draft: {
    running: 'Menyusun draf aksi persetujuan',
    completed: 'Draf aksi dibuat',
    failed: 'Gagal membuat draf aksi',
  },
  read_file_context: {
    running: 'Membaca berkas lampiran konteks',
    completed: 'Berkas lampiran dibaca',
    failed: 'Gagal membaca berkas lampiran',
  },
  ask_user: {
    running: 'Menyiapkan pertanyaan klarifikasi',
    completed: 'Menunggu jawaban Anda',
    failed: 'Gagal menyiapkan pertanyaan',
  },
  update_task_plan: {
    running: 'Memperbarui rencana kerja',
    completed: 'Rencana kerja diperbarui',
    failed: 'Gagal memperbarui rencana kerja',
  },
  list_gmail_messages: {
    running: 'Mencari email masuk di Gmail',
    completed: 'Daftar email diperiksa',
    failed: 'Gagal mencari email',
  },
  read_gmail_message: {
    running: 'Membaca isi email Gmail',
    completed: 'Isi email dibaca',
    failed: 'Gagal membaca isi email',
  },
  list_linked_google_files: {
    running: 'Memeriksa file Google tertaut',
    completed: 'Daftar file Google diperiksa',
    failed: 'Gagal memeriksa file Google',
  },
  read_google_sheet: {
    running: 'Membaca data Google Sheets',
    completed: 'Data Google Sheets dibaca',
    failed: 'Gagal membaca Google Sheets',
  },
  read_google_doc: {
    running: 'Membaca isi Google Docs',
    completed: 'Isi Google Docs dibaca',
    failed: 'Gagal membaca Google Docs',
  },
  draft_google_sheet_create: {
    running: 'Menyusun draf spreadsheet baru',
    completed: 'Draf Google Sheets dibuat',
    failed: 'Gagal membuat draf Google Sheets',
  },
  draft_google_sheet_append_rows: {
    running: 'Menyusun draf tambah baris Sheets',
    completed: 'Draf tambah baris dibuat',
    failed: 'Gagal membuat draf tambah baris',
  },
  draft_google_sheet_update_range: {
    running: 'Menyusun draf perubahan sel Sheets',
    completed: 'Draf perubahan sel dibuat',
    failed: 'Gagal membuat draf perubahan sel',
  },
  draft_google_doc_create: {
    running: 'Menyusun draf Google Docs baru',
    completed: 'Draf Google Docs dibuat',
    failed: 'Gagal membuat draf Google Docs',
  },
  draft_google_doc_edit_text: {
    running: 'Menyusun draf edit Google Docs',
    completed: 'Draf edit Google Docs dibuat',
    failed: 'Gagal membuat draf edit Google Docs',
  },
  list_google_calendars: {
    running: 'Memeriksa daftar kalender Google',
    completed: 'Daftar kalender diperiksa',
    failed: 'Gagal memeriksa daftar kalender',
  },
  read_google_calendar_events: {
    running: 'Membaca jadwal Google Calendar',
    completed: 'Jadwal kalender dibaca',
    failed: 'Gagal membaca jadwal kalender',
  },
  draft_google_calendar_event_create: {
    running: 'Menyusun draf jadwal baru',
    completed: 'Draf jadwal dibuat',
    failed: 'Gagal membuat draf jadwal',
  },
  draft_google_calendar_event_update: {
    running: 'Menyusun draf perubahan jadwal',
    completed: 'Draf perubahan jadwal dibuat',
    failed: 'Gagal membuat draf perubahan jadwal',
  },
};

const DRAFT_TOOL_NAMES = new Set([
  'create_action_draft',
  'draft_google_sheet_create',
  'draft_google_sheet_append_rows',
  'draft_google_sheet_update_range',
  'draft_google_doc_create',
  'draft_google_doc_edit_text',
  'draft_google_calendar_event_create',
  'draft_google_calendar_event_update',
]);

export function getToolStepLabel(
  toolName: string,
  status: ChatTraceStep['status'],
): string {
  const entry = TOOL_LABELS[toolName];
  if (entry !== undefined) {
    return entry[status];
  }
  if (status === 'running') {
    return `Menjalankan ${toolName}`;
  }
  if (status === 'failed') {
    return `Gagal menjalankan ${toolName}`;
  }
  return `${toolName} selesai`;
}

export function mapToolCallToTraceStep(toolCall: ToolCallResource): ChatTraceStep {
  const status: ChatTraceStep['status'] =
    toolCall.status === 'pending'
      ? 'running'
      : toolCall.status === 'failed'
        ? 'failed'
        : 'completed';

  return {
    id: toolCall.id,
    toolCallId: toolCall.tool_call_id,
    toolName: toolCall.tool_name,
    stepNumber: toolCall.step_number,
    status,
    latencyMs: toolCall.latency_ms,
    errorMessage: toolCall.error_message,
    resultSummary: toolCall.result_summary,
  };
}

function readOptionalString(
  record: Record<string, unknown> | null | undefined,
  key: string,
): string | null {
  if (record === null || record === undefined) {
    return null;
  }
  const value = record[key];
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

export interface ExtractDraftSummariesOptions {
  readonly isActiveRun?: boolean;
}

export function extractDraftSummaries(
  steps: readonly ChatTraceStep[],
  draftStatuses?: Readonly<Record<string, ChatDraftStatusSnapshot>>,
  options?: ExtractDraftSummariesOptions,
): readonly ChatDraftSummary[] {
  const drafts: ChatDraftSummary[] = [];
  const seenIds = new Set<string>();

  for (const step of steps) {
    if (!DRAFT_TOOL_NAMES.has(step.toolName) || step.status !== 'completed') {
      continue;
    }
    const draftId = extractDraftIdFromSummary(step.resultSummary);
    if (draftId === null || seenIds.has(draftId)) {
      continue;
    }
    seenIds.add(draftId);
    const liveSnapshot = draftStatuses?.[draftId];
    const hasLiveStatus = liveSnapshot !== undefined;
    const statusResolved = hasLiveStatus
      ? true
      : draftStatuses !== undefined && options?.isActiveRun !== true
        ? false
        : undefined;
    drafts.push({
      draftId,
      actionType: readOptionalString(step.resultSummary, 'action_type'),
      title: readOptionalString(step.resultSummary, 'title'),
      summary: readOptionalString(step.resultSummary, 'summary'),
      status: hasLiveStatus ? liveSnapshot.status : readOptionalString(step.resultSummary, 'status'),
      ...(hasLiveStatus ? { executionError: liveSnapshot.execution_error ?? null } : {}),
      ...(statusResolved !== undefined ? { statusResolved } : {}),
      duplicateWarning: readOptionalString(step.resultSummary, 'duplicate_warning'),
      autoApproved: step.resultSummary?.auto_approved === true,
    });
  }

  return drafts;
}

export function formatActionTypeLabel(actionType: string | null): string {
  switch (actionType) {
    case 'record_purchase':
      return 'Pencatatan Pembelian';
    case 'record_sale':
      return 'Pencatatan Penjualan';
    case 'stock_adjustment':
      return 'Penyesuaian Stok';
    case 'purchase_order_draft':
      return 'Draf Pesanan Pembelian';
    case 'invoice_draft':
      return 'Draf Faktur';
    case 'followup_message':
      return 'Pesan Tindak Lanjut';
    case 'google_sheet_create':
      return 'Buat Google Sheets';
    case 'google_sheet_append_rows':
      return 'Tambah Baris Google Sheets';
    case 'google_sheet_update_range':
      return 'Ubah Sel Google Sheets';
    case 'google_doc_create':
      return 'Buat Google Docs';
    case 'google_doc_edit_text':
      return 'Edit Google Docs';
    case 'google_calendar_event_create':
      return 'Buat Jadwal Google Calendar';
    case 'google_calendar_event_update':
      return 'Ubah Jadwal Google Calendar';
    default:
      return 'Draf Aksi HITL';
  }
}
