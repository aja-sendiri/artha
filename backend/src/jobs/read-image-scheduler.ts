import type { ContextsRepository } from '../modules/contexts/contexts.dto.js';
import type { JobQueue } from './job-queue.dto.js';
import { sanitizeJobError } from './postgres-job-queue.js';

const SCAN_INTERVAL_MS = 5_000;
const SCAN_LIMIT = 20;

export async function enqueuePendingImages(
  queue: Pick<JobQueue, 'enqueueReadImage'>,
  repo: Pick<ContextsRepository, 'listPendingImages'>,
): Promise<void> {
  if (queue.enqueueReadImage === undefined) {
    return;
  }
  for (const file of await repo.listPendingImages(SCAN_LIMIT)) {
    await queue.enqueueReadImage({
      context_file_id: file.id,
      user_id: file.user_id,
      workspace_id: file.workspace_id,
    });
  }
}

export function startReadImageScheduler(
  queue: Pick<JobQueue, 'enqueueReadImage'>,
  repo: Pick<ContextsRepository, 'listPendingImages'>,
): { stop(): void } {
  let running = false;

  const timer = setInterval(() => {
    if (running) {
      return;
    }
    running = true;
    void enqueuePendingImages(queue, repo)
      .catch((error: unknown) => {
        console.error(
          JSON.stringify({
            timestamp: new Date().toISOString(),
            level: 'error',
            event: 'read_image_scheduler_error',
            error: sanitizeJobError(error),
          }),
        );
      })
      .finally(() => {
        running = false;
      });
  }, SCAN_INTERVAL_MS);
  timer.unref?.();

  return { stop: () => clearInterval(timer) };
}
