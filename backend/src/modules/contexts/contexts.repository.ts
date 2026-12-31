import { z } from 'zod';
import { AppException } from '../../exceptions/app-exception.js';
import { getSupabaseAdmin } from '../../lib/supabase.js';
import {
  escapeIlikePattern,
  normalizeSearchQuery,
} from '../approvals/approvals.queries.js';
import type {
  ContextAiResultDto,
  ContextAuditLogInputDto,
  ContextFileRowDto,
  ContextFileScope,
  ContextsListWithMetaDto,
  ContextsRepository,
  CreateContextRecordInput,
  ListContextsQueryDto,
  PendingImageDto,
} from './contexts.dto.js';
import {
  DEFAULT_CONTEXTS_LIMIT,
  contextAiStatusSchema,
  contextFileScopeSchema,
  contextSourceTypeSchema,
} from './contexts.request.js';

const CONTEXT_FILES_BUCKET = 'context-files';

const CONTEXT_FILE_COLUMNS =
  'id, user_id, workspace_id, file_name, source_type, storage_path, mime_type, file_size, content_hash, scope, ai_status, ai_extracted_json, ai_confidence, error_message, created_at, updated_at';

const DEFAULT_DB_ERROR_MESSAGE = 'Terjadi kesalahan saat memproses data file.';

export function throwSanitizedContextsDbError(
  operation: string,
  error: { readonly code?: string | undefined; readonly message: string },
  publicMessage = DEFAULT_DB_ERROR_MESSAGE,
): never {
  console.error(
    JSON.stringify({
      scope: 'contexts_repository',
      operation,
      code: error.code ?? null,
    }),
  );
  throw new AppException(500, publicMessage);
}

function logSanitizedContextsError(
  operation: string,
  error: { readonly code?: string | undefined; readonly message: string },
): void {
  console.error(
    JSON.stringify({
      scope: 'contexts_repository',
      operation,
      code: error.code ?? null,
    }),
  );
}

const contextFileRowSchema = z.object({
  id: z.string(),
  user_id: z.string(),
  workspace_id: z.string(),
  file_name: z.string(),
  source_type: contextSourceTypeSchema,
  storage_path: z.string().nullable(),
  mime_type: z.string().nullable(),
  file_size: z.union([z.number(), z.string()]).nullable(),
  content_hash: z.string(),
  scope: contextFileScopeSchema.optional().default('library'),
  ai_status: contextAiStatusSchema,
  ai_extracted_json: z.record(z.string(), z.unknown()).nullable(),
  ai_confidence: z.union([z.number(), z.string()]).nullable(),
  error_message: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
});

const pendingImagesSchema = z.array(
  contextFileRowSchema.pick({ id: true, user_id: true, workspace_id: true }),
);

const contextFileRowsSchema = z.array(contextFileRowSchema);

function parseRow(raw: unknown): ContextFileRowDto {
  const parsed = contextFileRowSchema.safeParse(raw);
  if (!parsed.success) {
    throw new AppException(500, 'Database row for context_files failed validation');
  }
  return parsed.data;
}

function parseRows(raw: unknown): ContextFileRowDto[] {
  const parsed = contextFileRowsSchema.safeParse(raw);
  if (!parsed.success) {
    throw new AppException(500, 'Database rows for context_files failed validation');
  }
  return parsed.data;
}

export function resolveContextSearchPattern(rawQuery: string | undefined): string | null {
  if (rawQuery === undefined) {
    return null;
  }
  const normalized = normalizeSearchQuery(rawQuery);
  if (normalized === '') {
    return null;
  }
  const escaped = escapeIlikePattern(normalized);
  if (escaped === '') {
    return null;
  }
  return `%${escaped}%`;
}

export const supabaseContextsRepository: ContextsRepository = {
  async list(
    query: ListContextsQueryDto,
    userId: string,
    workspaceId: string,
  ): Promise<ContextFileRowDto[]> {
    const result = await supabaseContextsRepository.listWithMeta(query, userId, workspaceId);
    return result.rows;
  },

  async listWithMeta(
    query: ListContextsQueryDto,
    userId: string,
    workspaceId: string,
  ): Promise<ContextsListWithMetaDto> {
    const supabase = getSupabaseAdmin();
    let builder = supabase
      .from('context_files')
      .select(CONTEXT_FILE_COLUMNS, { count: 'exact' })
      .eq('user_id', userId)
      .eq('workspace_id', workspaceId)
      .eq('scope', query.scope ?? 'library')
      .order('created_at', { ascending: false })
      .order('id', { ascending: false });

    if (query.source_type !== undefined) {
      builder = builder.eq('source_type', query.source_type);
    }

    if (query.ai_status !== undefined) {
      builder = builder.eq('ai_status', query.ai_status);
    }

    const searchPattern = resolveContextSearchPattern(query.q);
    if (searchPattern !== null) {
      builder = builder.ilike('file_name', searchPattern);
    }

    const shouldPaginate = query.limit !== undefined || query.offset !== undefined;
    const resolvedLimit = shouldPaginate ? (query.limit ?? DEFAULT_CONTEXTS_LIMIT) : undefined;
    const resolvedOffset = shouldPaginate ? (query.offset ?? 0) : 0;

    if (resolvedLimit !== undefined) {
      builder = builder.range(resolvedOffset, resolvedOffset + resolvedLimit - 1);
    }

    const { data, count, error } = await builder;
    if (error !== null) {
      throwSanitizedContextsDbError('listWithMeta', error);
    }

    const rows = parseRows(data ?? []);
    const total = count ?? rows.length;
    return {
      rows,
      total,
      limit: resolvedLimit ?? rows.length,
      offset: resolvedOffset,
    };
  },

  async findById(
    id: string,
    userId: string,
    workspaceId: string,
  ): Promise<ContextFileRowDto | null> {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('context_files')
      .select(CONTEXT_FILE_COLUMNS)
      .eq('id', id)
      .eq('user_id', userId)
      .eq('workspace_id', workspaceId)
      .maybeSingle();

    if (error !== null) {
      throwSanitizedContextsDbError('findById', error);
    }

    return data === null ? null : parseRow(data);
  },

  async findDuplicateByHash(
    contentHash: string,
    userId: string,
    workspaceId: string,
    scope: ContextFileScope = 'library',
  ): Promise<ContextFileRowDto | null> {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('context_files')
      .select(CONTEXT_FILE_COLUMNS)
      .eq('user_id', userId)
      .eq('workspace_id', workspaceId)
      .eq('scope', scope)
      .eq('content_hash', contentHash)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error !== null) {
      throwSanitizedContextsDbError('findDuplicateByHash', error);
    }

    return data === null ? null : parseRow(data);
  },

  async create(input: CreateContextRecordInput): Promise<ContextFileRowDto> {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('context_files')
      .insert({ ...input, scope: input.scope ?? 'library' })
      .select(CONTEXT_FILE_COLUMNS)
      .single();

    if (error !== null) {
      throwSanitizedContextsDbError('create', error);
    }

    return parseRow(data);
  },

  async listPendingImages(limit: number): Promise<PendingImageDto[]> {
    const { data, error } = await getSupabaseAdmin()
      .from('context_files')
      .select('id, user_id, workspace_id')
      .eq('source_type', 'image')
      .eq('ai_status', 'pending')
      .not('storage_path', 'is', null)
      .order('created_at', { ascending: true })
      .limit(limit);

    if (error !== null) {
      throwSanitizedContextsDbError('listPendingImages', error);
    }
    return pendingImagesSchema.parse(data ?? []);
  },

  async updateAiResult(
    id: string,
    userId: string,
    workspaceId: string,
    result: ContextAiResultDto,
  ): Promise<void> {
    const { error } = await getSupabaseAdmin()
      .from('context_files')
      .update(result)
      .eq('id', id)
      .eq('user_id', userId)
      .eq('workspace_id', workspaceId);

    if (error !== null) {
      throwSanitizedContextsDbError('updateAiResult', error);
    }
  },

  async deleteById(id: string, userId: string, workspaceId: string): Promise<boolean> {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('context_files')
      .delete()
      .eq('id', id)
      .eq('user_id', userId)
      .eq('workspace_id', workspaceId)
      .select('id');

    if (error !== null) {
      throwSanitizedContextsDbError('deleteById', error);
    }

    return Array.isArray(data) && data.length > 0;
  },

  async updateSnapshot(id, userId, workspaceId, patch) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('context_files')
      .update({
        file_name: patch.file_name,
        storage_path: patch.storage_path,
        mime_type: patch.mime_type,
        file_size: patch.file_size,
        content_hash: patch.content_hash,
        ai_status: patch.ai_status,
        ai_extracted_json: patch.ai_extracted_json,
        ai_confidence: patch.ai_confidence,
        error_message: patch.error_message,
      })
      .eq('id', id)
      .eq('user_id', userId)
      .eq('workspace_id', workspaceId)
      .select(CONTEXT_FILE_COLUMNS)
      .maybeSingle();

    if (error !== null) {
      throwSanitizedContextsDbError('updateSnapshot', error);
    }

    return data === null ? null : parseRow(data);
  },

  async uploadToStorage(path: string, bytes: Uint8Array, mimeType: string): Promise<void> {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase.storage
      .from(CONTEXT_FILES_BUCKET)
      .upload(path, bytes, {
        contentType: mimeType,
        upsert: false,
      });

    if (error !== null) {
      throwSanitizedContextsDbError(
        'uploadToStorage',
        { message: error.message },
        'Gagal mengunggah file ke penyimpanan.',
      );
    }
  },

  async removeFromStorage(path: string): Promise<void> {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase.storage.from(CONTEXT_FILES_BUCKET).remove([path]);
    if (error !== null) {
      logSanitizedContextsError('removeFromStorage', { message: error.message });
    }
  },

  async createSignedDownloadUrl(
    path: string,
    expiresInSeconds: number,
    downloadFileName: string,
  ): Promise<string | null> {
    try {
      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase.storage
        .from(CONTEXT_FILES_BUCKET)
        .createSignedUrl(path, expiresInSeconds, {
          download: downloadFileName,
        });

      if (error !== null || data === null) {
        console.error(
          JSON.stringify({
            scope: 'contexts',
            operation: 'create_signed_url',
            ok: false,
          }),
        );
        return null;
      }

      return typeof data.signedUrl === 'string' && data.signedUrl.trim() !== ''
        ? data.signedUrl
        : null;
    } catch {
      console.error(
        JSON.stringify({
          scope: 'contexts',
          operation: 'create_signed_url',
          ok: false,
        }),
      );
      return null;
    }
  },

  async recordAuditLog(entry: ContextAuditLogInputDto): Promise<void> {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase.from('audit_logs').insert(entry);
    if (error !== null) {
      logSanitizedContextsError('recordAuditLog', error);
    }
  },
};
