import { describe, expect, test } from 'bun:test';
import type { SqlQueryExecutor } from '../../src/jobs/job-queue.dto.js';
import {
  DEAD_BUG_REPORT_JOB_MESSAGE,
  reconcileDeadBugReportJobs,
} from '../../src/jobs/handlers/bug-report-reconcile.js';

describe('bug report dead job reconciliation', () => {
  test('marks queued reports failed when their sync job is dead and no active job exists', async () => {
    const calls: Array<{ text: string; values: readonly unknown[] }> = [];
    const executor: SqlQueryExecutor = {
      async query(text, values = []) {
        calls.push({ text, values });
        return [{ id: 'report-1' }];
      },
    };

    const count = await reconcileDeadBugReportJobs(executor);

    expect(count).toBe(1);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.text).toContain("set status = 'failed'");
    expect(calls[0]?.text).toContain("dead.status = 'dead'");
    expect(calls[0]?.text).toContain("active.status in ('queued', 'running', 'retrying', 'completed')");
    expect(calls[0]?.values).toEqual([DEAD_BUG_REPORT_JOB_MESSAGE]);
  });

  test('returns zero when no dead jobs need reconciliation', async () => {
    const executor: SqlQueryExecutor = {
      async query() {
        return [];
      },
    };

    expect(await reconcileDeadBugReportJobs(executor)).toBe(0);
  });
});
