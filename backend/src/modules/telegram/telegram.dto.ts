export type TelegramChatType = 'private' | 'group' | 'supergroup' | 'channel';

export interface TelegramConnectionDto {
  readonly user_id: string;
  readonly chat_id: number;
  readonly chat_type: TelegramChatType;
  readonly telegram_username: string | null;
  readonly display_name: string | null;
  readonly target_workspace_id: string | null;
  readonly notify_approvals: boolean;
  readonly needs_reconnect: boolean;
  readonly last_error: string | null;
  readonly connected_at: string;
}

export interface UpdateTelegramSettingsDto {
  readonly notify_approvals?: boolean | undefined;
  readonly target_workspace_id?: string | null | undefined;
}

export interface ConsumedTelegramNonceDto {
  readonly user_id: string;
  readonly workspace_id: string | null;
}

export interface TelegramRepository {
  findByUserId(userId: string): Promise<TelegramConnectionDto | null>;
  findByChatId(chatId: number): Promise<TelegramConnectionDto | null>;
  saveConnection(connection: Omit<TelegramConnectionDto, 'connected_at'>): Promise<TelegramConnectionDto>;
  updateSettings(
    userId: string,
    settings: UpdateTelegramSettingsDto,
  ): Promise<TelegramConnectionDto | null>;
  migrateChatId(oldChatId: number, newChatId: number): Promise<void>;
  markReconnectByUserId(userId: string, message: string): Promise<void>;
  markReconnectByChatId(chatId: number, message: string): Promise<void>;
  removeByUserId(userId: string): Promise<void>;
  createLinkNonce(input: {
    readonly tokenHash: string;
    readonly userId: string;
    readonly workspaceId: string | null;
    readonly expiresAt: string;
  }): Promise<void>;
  consumeLinkNonce(tokenHash: string): Promise<ConsumedTelegramNonceDto | null>;
}

export interface TelegramSender {
  sendMessage(input: {
    readonly chatId: number | string;
    readonly textHtml: string;
    readonly buttons?: ReadonlyArray<{ readonly text: string; readonly url: string }> | undefined;
  }): Promise<void>;
}
