import { randomUUID } from 'node:crypto';
import { env } from '../config/env.js';
import { createAgentRunJobHandler } from '../modules/chat/agent/run-orchestrator.js';
import { createExecuteApprovalJobHandler } from './handlers/execute-approval.js';
import { createBugReportSyncJobHandler } from './handlers/bug-report-sync.js';
import { startBugReportReconcileScheduler } from './handlers/bug-report-reconcile.js';
import { supabaseContextsRepository } from '../modules/contexts/contexts.repository.js';
import { createReadImageJobHandler } from './handlers/read-image.js';
import { createSendEmailJobHandler } from './handlers/send-email.js';
import { createSyncGmailJobHandler } from './handlers/sync-gmail.js';
import { createSyncGoogleFileJobHandler } from './handlers/sync-google-file.js';
import {
  createScheduledTaskRunJobHandler,
  startScheduledTasksScheduler,
} from './handlers/scheduled-task-run.js';
import { createSupabaseScheduledTaskRunRepository } from './handlers/scheduled-task-run.repository.js';
import { closeJobQueue, getJobQueue } from './job-queue.js';
import { startReadImageScheduler } from './read-image-scheduler.js';
import {
  createWorkerRunner,
  type JobHandlerRegistry,
} from './worker-runner.js';

export function createDefaultHandlers(): JobHandlerRegistry {
  return {
    agent_run: createAgentRunJobHandler({ jobQueue: getJobQueue() }),
    execute_approved_action: createExecuteApprovalJobHandler(),
    send_email: createSendEmailJobHandler(),
    sync_gmail: createSyncGmailJobHandler(),
    sync_google_file: createSyncGoogleFileJobHandler(),
    scheduled_task_run: createScheduledTaskRunJobHandler(),
    read_image: createReadImageJobHandler(),
    bug_report_sync: createBugReportSyncJobHandler(),
  };
}

export function startWorkerProcess(
  handlers: JobHandlerRegistry = createDefaultHandlers(),
): void {
  const queue = getJobQueue();
  const workerId = `worker-${process.pid}-${randomUUID().slice(0, 8)}`;

  const runner = createWorkerRunner({
    queue,
    handlers,
    workerId,
    pollIntervalMs: env.workerPollIntervalMs,
    leaseSeconds: env.workerLeaseSeconds,
    concurrency: env.workerConcurrency,
  });

  const scheduledTaskRunRepo = createSupabaseScheduledTaskRunRepository();
  const scheduledTasksScheduler = startScheduledTasksScheduler({
    claimDueTasks: () => scheduledTaskRunRepo.claimDueTasksAndEnqueue(),
  });

  const imageScheduler =
    env.aiVisionModel === ''
      ? null
      : startReadImageScheduler(queue, supabaseContextsRepository);
  const bugReportReconcileScheduler = startBugReportReconcileScheduler();

  let shuttingDown = false;
  const handleShutdown = async (): Promise<void> => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    scheduledTasksScheduler.stop();
    bugReportReconcileScheduler.stop();
    imageScheduler?.stop();
    try {
      await runner.stop();
    } finally {
      await closeJobQueue();
    }
  };

  const onSigint = (): void => {
    void handleShutdown().finally(() => {
      process.exit(0);
    });
  };
  const onSigterm = (): void => {
    void handleShutdown().finally(() => {
      process.exit(0);
    });
  };

  process.once('SIGINT', onSigint);
  process.once('SIGTERM', onSigterm);

  runner.start();
}

if (import.meta.main) {
  startWorkerProcess();
}
