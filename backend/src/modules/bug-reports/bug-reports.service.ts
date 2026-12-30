import { isUniqueViolation } from '../../lib/db-helpers.js';
import type { JobQueue } from '../../jobs/job-queue.dto.js';
import { getJobQueue } from '../../jobs/job-queue.js';
import type {
  BugReportRecord,
  BugReportsRepository,
  CreateBugReportInputDto,
  ListBugReportsQueryDto,
} from './bug-reports.dto.js';
import { defaultBugReportsRepository } from './bug-reports.repository.js';

export interface BugReportsServiceDeps {
  readonly repo?: BugReportsRepository | undefined;
  readonly enqueueSync?:
    | ((payload: {
        readonly bug_report_id: string;
        readonly user_id: string;
        readonly workspace_id: string;
      }) => Promise<unknown>)
    | undefined;
  readonly jobQueue?: JobQueue | undefined;
}

function resolveEnqueueSync(
  deps?: BugReportsServiceDeps,
): (payload: {
  readonly bug_report_id: string;
  readonly user_id: string;
  readonly workspace_id: string;
}) => Promise<unknown> {
  if (deps?.enqueueSync !== undefined) {
    return deps.enqueueSync;
  }
  if (deps?.jobQueue?.enqueueBugReportSync !== undefined) {
    const queue = deps.jobQueue;
    return (payload) => queue.enqueueBugReportSync!(payload);
  }
  const queue = getJobQueue();
  return (payload) => queue.enqueueBugReportSync!(payload);
}

export async function listBugReports(
  userId: string,
  workspaceId: string,
  query: ListBugReportsQueryDto,
  deps?: BugReportsServiceDeps,
): Promise<BugReportRecord[]> {
  const repo = deps?.repo ?? defaultBugReportsRepository;
  return repo.listByUser(userId, workspaceId, query);
}

export async function createBugReport(
  userId: string,
  workspaceId: string,
  input: CreateBugReportInputDto,
  deps?: BugReportsServiceDeps,
): Promise<BugReportRecord> {
  const repo = deps?.repo ?? defaultBugReportsRepository;
  const existing = await repo.findByRequestId(userId, workspaceId, input.request_id);
  if (existing !== null) {
    return existing;
  }
  let report: BugReportRecord;
  try {
    report = await repo.createForUser(userId, workspaceId, input);
  } catch (error: unknown) {
    if (!isUniqueViolation(error)) {
      throw error;
    }
    const raced = await repo.findByRequestId(userId, workspaceId, input.request_id);
    if (raced !== null) {
      return raced;
    }
    throw error;
  }
  try {
    await resolveEnqueueSync(deps)({
      bug_report_id: report.id,
      user_id: userId,
      workspace_id: workspaceId,
    });
  } catch (error: unknown) {
    const code =
      typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string'
        ? error.code
        : null;
    console.error(
      JSON.stringify({
        timestamp: new Date().toISOString(),
        scope: 'bug_reports_service',
        operation: 'enqueueSync',
        bug_report_id: report.id,
        request_id: input.request_id,
        code,
      }),
    );
  }
  return report;
}
