import { randomUUID } from 'node:crypto';
import { AppException } from '../exceptions/app-exception.js';
import type {
  EnqueueSyncGoogleFileResult,
  JobRecord,
  SqlQueryExecutor,
  SyncGoogleFileJobPayload,
} from './job-queue.dto.js';

export async function enqueueSyncGoogleFileForExecutor(
  executor: SqlQueryExecutor,
  jobColumns: string,
  maxAttempts: number,
  parseJobRow: (raw: unknown) => JobRecord,
  payload: SyncGoogleFileJobPayload,
): Promise<EnqueueSyncGoogleFileResult> {
  const existingRows = await executor.query(
    `select ${jobColumns}
     from public.job_queue
     where ref_id = $1
       and user_id = $2
       and workspace_id = $3
       and job_type = 'sync_google_file'
       and status in ('queued', 'running', 'retrying')
     order by created_at desc
     limit 1`,
    [payload.google_drive_file_id, payload.user_id, payload.workspace_id],
  );
  if (existingRows[0] !== undefined) {
    return { job: parseJobRow(existingRows[0]), alreadyQueued: true };
  }

  const idempotencyKey = `sync_google_file:${payload.google_drive_file_id}:${randomUUID()}`;
  const inserted = await executor.query(
    `insert into public.job_queue (job_type, workspace_id, payload, idempotency_key, status, attempts, max_attempts, run_after, user_id, ref_id)
     values ('sync_google_file', $1, $2::jsonb, $3, 'queued', 0, $4, now(), $5, $6)
     on conflict (ref_id) where job_type = 'sync_google_file' and ref_id is not null and status in ('queued', 'running', 'retrying') do nothing
     returning ${jobColumns}`,
    [
      payload.workspace_id,
      JSON.stringify(payload),
      idempotencyKey,
      maxAttempts,
      payload.user_id,
      payload.google_drive_file_id,
    ],
  );

  if (inserted[0] !== undefined) {
    return { job: parseJobRow(inserted[0]), alreadyQueued: false };
  }

  const racedRows = await executor.query(
    `select ${jobColumns}
     from public.job_queue
     where ref_id = $1
       and user_id = $2
       and workspace_id = $3
       and job_type = 'sync_google_file'
       and status in ('queued', 'running', 'retrying')
     order by created_at desc
     limit 1`,
    [payload.google_drive_file_id, payload.user_id, payload.workspace_id],
  );
  if (racedRows[0] === undefined) {
    throw new AppException(500, 'Failed to enqueue or retrieve sync_google_file job.');
  }
  return { job: parseJobRow(racedRows[0]), alreadyQueued: true };
}
