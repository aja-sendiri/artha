import { getJobSqlClient } from '../job-queue.js';
import type { SqlQueryExecutor } from '../job-queue.dto.js';
import { createBunSqlExecutor, sanitizeJobError } from '../postgres-job-queue.js';

export const DEAD_BUG_REPORT_JOB_MESSAGE =
  'Pengiriman laporan gagal diproses. Silakan kirim ulang laporan.';

const RECONCILE_INTERVAL_MS = 10_000;

export async function reconcileDeadBugReportJobs(executor: SqlQueryExecutor): Promise<number> {
  const rows = await executor.query(
    `update public.bug_reports br
     set status = 'failed',
         error_message = $1,
         updated_at = now()
     where br.status in ('queued', 'syncing')
       and br.github_issue_url is null
       and exists (
         select 1 from public.job_queue dead
         where dead.job_type = 'bug_report_sync'
           and dead.status = 'dead'
           and dead.payload->>'bug_report_id' = br.id::text
       )
       and not exists (
         select 1 from public.job_queue active
         where active.job_type = 'bug_report_sync'
           and active.status in ('queued', 'running', 'retrying', 'completed')
           and active.payload->>'bug_report_id' = br.id::text
       )
     returning br.id`,
    [DEAD_BUG_REPORT_JOB_MESSAGE],
  );
  return rows.length;
}

export function startBugReportReconcileScheduler(
  executor: SqlQueryExecutor = createBunSqlExecutor(getJobSqlClient()),
  intervalMs: number = RECONCILE_INTERVAL_MS,
): { stop(): void } {
  let running = false;

  const tick = (): void => {
    if (running) {
      return;
    }
    running = true;
    void reconcileDeadBugReportJobs(executor)
      .then((count) => {
        if (count > 0) {
          console.log(
            JSON.stringify({
              timestamp: new Date().toISOString(),
              level: 'info',
              scope: 'bug_report_reconcile',
              event: 'marked_failed',
              count,
            }),
          );
        }
      })
      .catch((error: unknown) => {
        console.error(
          JSON.stringify({
            timestamp: new Date().toISOString(),
            level: 'error',
            scope: 'bug_report_reconcile',
            event: 'reconcile_error',
            error: sanitizeJobError(error),
          }),
        );
      })
      .finally(() => {
        running = false;
      });
  };

  const timer = setInterval(tick, intervalMs);
  timer.unref?.();
  tick();

  return { stop: () => clearInterval(timer) };
}
