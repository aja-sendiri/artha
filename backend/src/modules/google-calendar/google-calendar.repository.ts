import { z } from 'zod';
import { AppException } from '../../exceptions/app-exception.js';
import { getSupabaseAdmin } from '../../lib/supabase.js';
import type {
  GoogleCalendarConnectionDto,
  GoogleCalendarConnectionRepository,
  UpdateGoogleCalendarSettingsDto,
} from './google-calendar.dto.js';

const CONNECTION_COLUMNS =
  'email, refresh_token_encrypted, granted_scopes, target_workspace_id, default_calendar_id, needs_reconnect, last_error';

const connectionRowSchema = z.object({
  email: z.string(),
  refresh_token_encrypted: z.string(),
  granted_scopes: z.array(z.string()).default([]),
  target_workspace_id: z.string().nullable().default(null),
  default_calendar_id: z.string().min(1).default('primary'),
  needs_reconnect: z.boolean().default(false),
  last_error: z.string().nullable().default(null),
});

function parseConnection(raw: unknown): GoogleCalendarConnectionDto {
  const parsed = connectionRowSchema.safeParse(raw);
  if (!parsed.success) {
    throw new AppException(500, 'Data koneksi Google Calendar tidak valid.');
  }
  return parsed.data;
}

export const supabaseGoogleCalendarConnectionRepository: GoogleCalendarConnectionRepository = {
  async find(userId) {
    const { data, error } = await getSupabaseAdmin()
      .from('google_calendar_connections')
      .select(CONNECTION_COLUMNS)
      .eq('user_id', userId)
      .maybeSingle();
    if (error) {
      console.error('Failed to find google_calendar_connections:', error.message);
      throw new AppException(500, 'Gagal memuat status Google Calendar.');
    }
    return data === null ? null : parseConnection(data);
  },

  async save(userId, connection) {
    const { error } = await getSupabaseAdmin()
      .from('google_calendar_connections')
      .upsert(
        {
          user_id: userId,
          email: connection.email,
          refresh_token_encrypted: connection.refresh_token_encrypted,
          granted_scopes: [...connection.granted_scopes],
          target_workspace_id: connection.target_workspace_id,
          default_calendar_id: connection.default_calendar_id,
          needs_reconnect: connection.needs_reconnect,
          last_error: connection.last_error,
        },
        { onConflict: 'user_id' },
      );
    if (error) {
      console.error('Failed to save google_calendar_connections:', error.message);
      throw new AppException(500, 'Gagal menyimpan koneksi Google Calendar.');
    }
  },

  async updateSettings(userId, settings: UpdateGoogleCalendarSettingsDto) {
    const patch: Record<string, unknown> = {};
    if (settings.target_workspace_id !== undefined) {
      patch.target_workspace_id = settings.target_workspace_id;
    }
    if (settings.default_calendar_id !== undefined) {
      patch.default_calendar_id = settings.default_calendar_id;
    }
    const { data, error } = await getSupabaseAdmin()
      .from('google_calendar_connections')
      .update(patch)
      .eq('user_id', userId)
      .select(CONNECTION_COLUMNS)
      .maybeSingle();
    if (error) {
      console.error('Failed to update google_calendar_connections:', error.message);
      throw new AppException(500, 'Gagal memperbarui pengaturan Google Calendar.');
    }
    return data === null ? null : parseConnection(data);
  },

  async markReconnect(userId, message) {
    const { error } = await getSupabaseAdmin()
      .from('google_calendar_connections')
      .update({ needs_reconnect: true, last_error: message })
      .eq('user_id', userId);
    if (error) {
      console.error('Failed to mark google_calendar_connections reconnect:', error.message);
    }
  },

  async remove(userId) {
    const { error } = await getSupabaseAdmin()
      .from('google_calendar_connections')
      .delete()
      .eq('user_id', userId);
    if (error) {
      console.error('Failed to delete google_calendar_connections:', error.message);
      throw new AppException(500, 'Gagal memutuskan koneksi Google Calendar.');
    }
  },
};
