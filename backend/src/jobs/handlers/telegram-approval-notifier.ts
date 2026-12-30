import { env, isTelegramConfigured } from '../../config/env.js';
import {
  TelegramBlockedError,
  escapeTelegramHtml,
  isPublicTelegramButtonUrl,
  sendTelegramMessage,
} from '../../lib/telegram-api.js';
import type { ActionDraftRowDto } from '../../modules/approvals/approvals.dto.js';
import type { TelegramRepository, TelegramSender } from '../../modules/telegram/telegram.dto.js';
import { supabaseTelegramRepository } from '../../modules/telegram/telegram.repository.js';

export interface TelegramApprovalNotifierDeps {
  readonly repo?: TelegramRepository | undefined;
  readonly sender?: TelegramSender | undefined;
  readonly configured?: boolean | undefined;
  readonly frontendUrl?: string | undefined;
}

export async function notifyPendingApprovalViaTelegram(
  draft: ActionDraftRowDto,
  deps: TelegramApprovalNotifierDeps = {},
): Promise<boolean> {
  const configured = deps.configured ?? isTelegramConfigured();
  if (!configured) {
    return false;
  }
  const repo = deps.repo ?? supabaseTelegramRepository;
  const sender = deps.sender ?? { sendMessage: sendTelegramMessage };
  const frontendUrl = deps.frontendUrl ?? env.frontendUrl;

  try {
    const connection = await repo.findByUserId(draft.user_id);
    if (connection === null || connection.needs_reconnect || !connection.notify_approvals) {
      return false;
    }
    if (
      connection.target_workspace_id !== null &&
      connection.target_workspace_id !== draft.workspace_id
    ) {
      return false;
    }

    const approvalUrl = new URL(
      `/approvals?draft=${encodeURIComponent(draft.id)}`,
      frontendUrl,
    ).toString();
    const safeTitle = escapeTelegramHtml(draft.title);
    const safeSummary =
      draft.summary !== null && draft.summary.trim() !== ''
        ? `\n${escapeTelegramHtml(draft.summary.trim().slice(0, 300))}`
        : '';

    const canUseButton = isPublicTelegramButtonUrl(approvalUrl);
    const linkSuffix = canUseButton ? '' : `\n${escapeTelegramHtml(approvalUrl)}`;
    await sender.sendMessage({
      chatId: connection.chat_id,
      textHtml: `<b>Draf menunggu persetujuan</b>\n${safeTitle}${safeSummary}${linkSuffix}`,
      ...(canUseButton ? { buttons: [{ text: 'Tinjau di Artha', url: approvalUrl }] } : {}),
    });
    return true;
  } catch (error: unknown) {
    if (error instanceof TelegramBlockedError) {
      await repo.markReconnectByUserId(draft.user_id, error.message);
      return false;
    }
    console.warn(
      JSON.stringify({
        event: 'telegram_approval_notify_failed',
        draft_id: draft.id,
        reason: error instanceof Error ? error.name : 'unknown',
      }),
    );
    return false;
  }
}
