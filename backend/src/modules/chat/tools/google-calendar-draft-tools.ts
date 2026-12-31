import { tool } from 'ai';
import { z } from 'zod';
import { AppException } from '../../../exceptions/app-exception.js';
import {
  DEFAULT_CALENDAR_TIMEZONE,
  validateCalendarEventTimes,
} from '../../../lib/google-calendar-api.js';
import { hasRequiredCalendarScopes } from '../../../lib/google-oauth.js';
import type {
  ActionDraftRowDto,
  ApprovalActionType,
  ApprovalsRepository,
} from '../../approvals/approvals.dto.js';
import type { GoogleCalendarConnectionRepository } from '../../google-calendar/google-calendar.dto.js';
import type { AgentMode } from '../chat-policies.dto.js';
import { buildDraftToolResult, isApprovedLikeStatus } from './draft-tool.helpers.js';

export interface GoogleCalendarDraftToolContext {
  readonly userId: string;
  readonly workspaceId: string;
  readonly sessionId: string;
  readonly messageId: string;
  readonly runId: string;
  readonly mode?: AgentMode | undefined;
  readonly approvalsRepo: ApprovalsRepository;
  readonly connRepo: GoogleCalendarConnectionRepository;
}

async function persistManualCalendarDraft(
  ctx: GoogleCalendarDraftToolContext,
  actionType: ApprovalActionType,
  title: string,
  summary: string | null,
  payload: Record<string, unknown>,
  toolCallId: string,
) {
  if ((ctx.mode ?? 'manual') === 'plan') {
    return {
      ok: false,
      error: 'Mode Plan hanya menyusun rencana tanpa membuat draf aksi Google Calendar.',
    };
  }
  const connection = await ctx.connRepo.find(ctx.userId);
  if (connection === null) {
    return {
      ok: false,
      error: 'Google Calendar belum terhubung. Minta pengguna menghubungkannya di Pengaturan > Integrasi.',
    };
  }
  if (connection.needs_reconnect || !hasRequiredCalendarScopes(connection.granted_scopes)) {
    return {
      ok: false,
      error: 'Koneksi Google Calendar perlu dihubungkan ulang di Pengaturan > Integrasi.',
    };
  }

  const safeCallId = toolCallId.trim() === '' ? 'default' : toolCallId.trim();
  const idempotencyKey = `${ctx.runId}:${safeCallId}`;
  const existing = await ctx.approvalsRepo.findByIdempotencyKey(
    idempotencyKey,
    ctx.userId,
    ctx.workspaceId,
  );
  if (existing !== null) {
    return buildDraftToolResult(
      existing,
      true,
      isApprovedLikeStatus(existing.status),
      'Draf Google Calendar yang sama sudah dibuat sebelumnya.',
    );
  }

  let created: ActionDraftRowDto;
  try {
    created = await ctx.approvalsRepo.create(
      {
        action_type: actionType,
        title,
        summary,
        payload: {
          ...payload,
          calendar_id:
            typeof payload.calendar_id === 'string' && payload.calendar_id.trim() !== ''
              ? payload.calendar_id.trim()
              : connection.default_calendar_id,
          time_zone:
            typeof payload.time_zone === 'string' && payload.time_zone.trim() !== ''
              ? payload.time_zone.trim()
              : DEFAULT_CALENDAR_TIMEZONE,
        },
        confidence_score: 90,
        total_amount: null,
        idempotency_key: idempotencyKey,
        duplicate_warning: null,
        session_id: ctx.sessionId,
        message_id: ctx.messageId,
        agent_run_id: ctx.runId,
      },
      ctx.userId,
      ctx.workspaceId,
    );
  } catch (error: unknown) {
    if (error instanceof AppException && error.statusCode === 409) {
      const raced = await ctx.approvalsRepo.findByIdempotencyKey(
        idempotencyKey,
        ctx.userId,
        ctx.workspaceId,
      );
      if (raced !== null) {
        return buildDraftToolResult(
          raced,
          true,
          isApprovedLikeStatus(raced.status),
          'Draf Google Calendar yang sama sudah dibuat sebelumnya.',
        );
      }
    }
    throw error;
  }

  await ctx.approvalsRepo.notifyPendingReview?.(created);
  return buildDraftToolResult(
    created,
    false,
    false,
    'Draf aksi Google Calendar dibuat dan menunggu persetujuan manual di halaman Persetujuan.',
  );
}

export function createGoogleCalendarDraftTools(ctx: GoogleCalendarDraftToolContext) {
  const draft_google_calendar_event_create = tool({
    description:
      'Membuat draf event baru di Google Calendar untuk ditinjau manual oleh pengguna (tidak langsung dieksekusi, tanpa izin otomatis). Gunakan format RFC 3339 dengan +07:00 atau tanggal YYYY-MM-DD.',
    inputSchema: z.object({
      title: z.string().trim().min(1).max(200),
      summary: z.string().trim().min(1).max(200),
      description: z.string().max(4000).optional(),
      location: z.string().max(500).optional(),
      calendar_id: z.string().trim().min(1).max(255).optional(),
      start_date_time: z.string().trim().min(1).max(64).optional(),
      end_date_time: z.string().trim().min(1).max(64).optional(),
      start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      draft_summary: z.string().max(500).optional(),
    }),
    execute: async (input, options) => {
      const timeError = validateCalendarEventTimes(
        {
          startDateTime: input.start_date_time,
          endDateTime: input.end_date_time,
          startDate: input.start_date,
          endDate: input.end_date,
        },
        true,
      );
      if (timeError !== null) {
        return {
          ok: false,
          error: timeError,
        };
      }
      return persistManualCalendarDraft(
        ctx,
        'google_calendar_event_create',
        input.title,
        input.draft_summary ?? `Buat jadwal "${input.summary}" di Google Calendar.`,
        {
          calendar_id: input.calendar_id,
          summary: input.summary,
          description: input.description ?? null,
          location: input.location ?? null,
          start_date_time: input.start_date_time ?? null,
          end_date_time: input.end_date_time ?? null,
          start_date: input.start_date ?? null,
          end_date: input.end_date ?? null,
        },
        options.toolCallId,
      );
    },
  });

  const draft_google_calendar_event_update = tool({
    description:
      'Membuat draf pembaruan event Google Calendar yang sudah ada untuk ditinjau manual oleh pengguna.',
    inputSchema: z.object({
      title: z.string().trim().min(1).max(200),
      event_id: z.string().trim().min(5).max(1024),
      calendar_id: z.string().trim().min(1).max(255).optional(),
      summary: z.string().trim().min(1).max(200).optional(),
      description: z.string().max(4000).optional(),
      location: z.string().max(500).optional(),
      start_date_time: z.string().trim().min(1).max(64).optional(),
      end_date_time: z.string().trim().min(1).max(64).optional(),
      start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      draft_summary: z.string().max(500).optional(),
    }),
    execute: async (input, options) => {
      const hasEditableField =
        input.summary !== undefined ||
        input.description !== undefined ||
        input.location !== undefined ||
        input.start_date_time !== undefined ||
        input.end_date_time !== undefined ||
        input.start_date !== undefined ||
        input.end_date !== undefined;
      if (!hasEditableField) {
        return {
          ok: false,
          error: 'Isi minimal satu field event Google Calendar yang akan diperbarui.',
        };
      }
      const timeError = validateCalendarEventTimes(
        {
          startDateTime: input.start_date_time,
          endDateTime: input.end_date_time,
          startDate: input.start_date,
          endDate: input.end_date,
        },
        false,
      );
      if (timeError !== null) {
        return { ok: false, error: timeError };
      }
      return persistManualCalendarDraft(
        ctx,
        'google_calendar_event_update',
        input.title,
        input.draft_summary ?? `Perbarui jadwal Google Calendar "${input.summary ?? input.event_id}".`,
        {
          event_id: input.event_id,
          calendar_id: input.calendar_id,
          ...(input.summary !== undefined ? { summary: input.summary } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.location !== undefined ? { location: input.location } : {}),
          ...(input.start_date_time !== undefined ? { start_date_time: input.start_date_time } : {}),
          ...(input.end_date_time !== undefined ? { end_date_time: input.end_date_time } : {}),
          ...(input.start_date !== undefined ? { start_date: input.start_date } : {}),
          ...(input.end_date !== undefined ? { end_date: input.end_date } : {}),
        },
        options.toolCallId,
      );
    },
  });

  return {
    draft_google_calendar_event_create,
    draft_google_calendar_event_update,
  };
}
