export interface ListAuditLogsQueryDto {
  readonly entity_type?: string | undefined;
  readonly limit: number;
}

export interface AuditLogRowDto {
  readonly id: string;
  readonly user_id: string;
  readonly entity_type: string;
  readonly entity_id: string | null;
  readonly event: string;
  readonly metadata: Record<string, unknown>;
  readonly created_at: string;
}

export interface AuditLogEntryDto extends AuditLogRowDto {
  readonly draft_title: string | null;
}

export interface AuditLogsRepository {
  list(query: ListAuditLogsQueryDto, userId: string, workspaceId: string): Promise<AuditLogRowDto[]>;
  findDraftTitles(
    draftIds: readonly string[],
    userId: string,
    workspaceId: string,
  ): Promise<ReadonlyMap<string, string>>;
}
