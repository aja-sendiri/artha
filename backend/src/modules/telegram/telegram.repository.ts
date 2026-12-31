import { z } from 'zod';
import { AppException } from '../../exceptions/app-exception.js';
import { getJobSqlClient } from '../../jobs/job-queue.js';
import { createBunSqlExecutor } from '../../jobs/postgres-job-queue.js';
import { timestampSchema } from '../../lib/db-helpers.js';
import { getSupabaseAdmin } from '../../lib/supabase.js';
import type {
  ConsumedTelegramNonceDto,
  TelegramConnectionDto,
  TelegramRepository,
  UpdateTelegramSettingsDto,
} from './telegram.dto.js';

const CONNECTION_COLUMNS =
  'user_id, chat_id, chat_type, telegram_username, display_name, target_workspace_id, notify_approvals, needs_reconnect, last_error, connected_at';

const connectionRowSchema = z.object({
  user_id: z.string(),
  chat_id: z.coerce.number().int(),
  chat_type: z.enum(['private', 'group', 'supergroup', 'channel']).default('private'),
  telegram_username: z.string().nullable().default(null),
  display_name: z.string().nullable().default(null),
  target_workspace_id: z.string().nullable().default(null),
  notify_approvals: z.boolean().default(true),
  needs_reconnect: z.boolean().default(false),
  last_error: z.string().nullable().default(null),
  connected_at: timestampSchema,
});

const nonceRowSchema = z.object({
  user_id: z.string(),
  workspace_id: z.string().nullable().default(null),
});

function parseConnection(raw: unknown): TelegramConnectionDto {
  const parsed = connectionRowSchema.safeParse(raw);
  if (!parsed.success) {
    throw new AppException(500, 'Data koneksi Telegram tidak valid.');
  }
  return parsed.data;
}

export const supabaseTelegramRepository: TelegramRepository = {
  async findByUserId(userId) {
    const { data, error } = await getSupabaseAdmin()
      .from('telegram_connections')
      .select(CONNECTION_COLUMNS)
      .eq('user_id', userId)
      .maybeSingle();
    if (error) {
      console.error('Failed to find telegram_connections:', error.message);
      throw new AppException(500, 'Gagal memuat status Telegram.');
    }
    return data === null ? null : parseConnection(data);
  },

  async findByChatId(chatId) {
    const { data, error } = await getSupabaseAdmin()
      .from('telegram_connections')
      .select(CONNECTION_COLUMNS)
      .eq('chat_id', chatId)
      .maybeSingle();
    if (error) {
      console.error('Failed to find telegram_connections by chat_id:', error.message);
      throw new AppException(500, 'Gagal memuat koneksi Telegram.');
    }
    return data === null ? null : parseConnection(data);
  },

  async saveConnection(connection) {
    const sql = getJobSqlClient();
    return sql.begin(async (tx) => {
      const exec = createBunSqlExecutor(tx);
      const displacedRows = await exec.query(
        `delete from public.telegram_connections
         where chat_id = $1
           and user_id <> $2
         returning user_id, target_workspace_id, telegram_username, display_name`,
        [connection.chat_id, connection.user_id],
      );
      for (const rawDisplaced of displacedRows) {
        const displaced = rawDisplaced as {
          readonly user_id?: unknown;
          readonly target_workspace_id?: unknown;
          readonly telegram_username?: unknown;
          readonly display_name?: unknown;
        };
        if (typeof displaced.user_id !== 'string') {
          continue;
        }
        const workspaceId =
          typeof displaced.target_workspace_id === 'string'
            ? displaced.target_workspace_id
            : null;
        if (workspaceId !== null) {
          await exec.query(
            `insert into public.audit_logs (user_id, workspace_id, entity_type, entity_id, event, metadata)
             values ($1, $2, 'telegram', $1, 'telegram_disconnected', $3::jsonb)`,
            [
              displaced.user_id,
              workspaceId,
              JSON.stringify({
                reason: 'chat_relinked_to_another_account',
                username: displaced.telegram_username ?? displaced.display_name ?? null,
              }),
            ],
          );
        }
      }

      const upsertedRows = await exec.query(
        `insert into public.telegram_connections (
           user_id, chat_id, chat_type, telegram_username, display_name,
           target_workspace_id, notify_approvals, needs_reconnect, last_error, connected_at
         )
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, now())
         on conflict (user_id) do update
           set chat_id = excluded.chat_id,
               chat_type = excluded.chat_type,
               telegram_username = excluded.telegram_username,
               display_name = excluded.display_name,
               target_workspace_id = excluded.target_workspace_id,
               notify_approvals = excluded.notify_approvals,
               needs_reconnect = excluded.needs_reconnect,
               last_error = excluded.last_error,
               connected_at = now()
         returning ${CONNECTION_COLUMNS}`,
        [
          connection.user_id,
          connection.chat_id,
          connection.chat_type,
          connection.telegram_username,
          connection.display_name,
          connection.target_workspace_id,
          connection.notify_approvals,
          connection.needs_reconnect,
          connection.last_error,
        ],
      );
      if (upsertedRows[0] === undefined) {
        throw new AppException(500, 'Gagal menyimpan koneksi Telegram.');
      }
      return parseConnection(upsertedRows[0]);
    });
  },

  async updateSettings(userId, settings: UpdateTelegramSettingsDto) {
    const patch: Record<string, unknown> = {};
    if (settings.notify_approvals !== undefined) {
      patch.notify_approvals = settings.notify_approvals;
    }
    if (settings.target_workspace_id !== undefined) {
      patch.target_workspace_id = settings.target_workspace_id;
    }
    const { data, error } = await getSupabaseAdmin()
      .from('telegram_connections')
      .update(patch)
      .eq('user_id', userId)
      .select(CONNECTION_COLUMNS)
      .maybeSingle();
    if (error) {
      console.error('Failed to update telegram_connections:', error.message);
      throw new AppException(500, 'Gagal memperbarui pengaturan Telegram.');
    }
    return data === null ? null : parseConnection(data);
  },

  async migrateChatId(oldChatId, newChatId) {
    const { error } = await getSupabaseAdmin()
      .from('telegram_connections')
      .update({ chat_id: newChatId, chat_type: 'supergroup' })
      .eq('chat_id', oldChatId);
    if (error) {
      console.error('Failed to migrate telegram chat_id:', error.message);
    }
  },

  async markReconnectByUserId(userId, message) {
    const { error } = await getSupabaseAdmin()
      .from('telegram_connections')
      .update({ needs_reconnect: true, last_error: message })
      .eq('user_id', userId);
    if (error) {
      console.error('Failed to mark telegram reconnect by user:', error.message);
    }
  },

  async markReconnectByChatId(chatId, message) {
    const { error } = await getSupabaseAdmin()
      .from('telegram_connections')
      .update({ needs_reconnect: true, last_error: message })
      .eq('chat_id', chatId);
    if (error) {
      console.error('Failed to mark telegram reconnect by chat:', error.message);
    }
  },

  async removeByUserId(userId) {
    const { error } = await getSupabaseAdmin()
      .from('telegram_connections')
      .delete()
      .eq('user_id', userId);
    if (error) {
      console.error('Failed to remove telegram_connections:', error.message);
      throw new AppException(500, 'Gagal memutuskan koneksi Telegram.');
    }
  },

  async createLinkNonce(input) {
    const { error } = await getSupabaseAdmin()
      .from('telegram_link_nonces')
      .insert({
        token_hash: input.tokenHash,
        user_id: input.userId,
        workspace_id: input.workspaceId,
        expires_at: input.expiresAt,
      });
    if (error) {
      console.error('Failed to create telegram link nonce:', error.message);
      throw new AppException(500, 'Gagal membuat tautan Telegram.');
    }
  },

  async consumeLinkNonce(tokenHash): Promise<ConsumedTelegramNonceDto | null> {
    const nowIso = new Date().toISOString();
    const { data, error } = await getSupabaseAdmin()
      .from('telegram_link_nonces')
      .update({ consumed_at: nowIso })
      .eq('token_hash', tokenHash)
      .is('consumed_at', null)
      .gt('expires_at', nowIso)
      .select('user_id, workspace_id')
      .maybeSingle();
    if (error) {
      console.error('Failed to consume telegram link nonce:', error.message);
      return null;
    }
    if (data === null) {
      return null;
    }
    const parsed = nonceRowSchema.safeParse(data);
    return parsed.success ? parsed.data : null;
  },
};
