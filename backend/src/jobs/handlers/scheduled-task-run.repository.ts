import { z } from 'zod';
import {
  SCHEDULED_TASK_COLUMNS,
  SCHEDULED_TASK_RUN_COLUMNS,
  scheduledTaskRowSchema,
  scheduledTaskRunRowSchema,
  type ScheduledTaskMode,
  type ScheduledTaskRecord,
  type ScheduledTaskRunRecord,
} from '../../modules/scheduled-tasks/scheduled-tasks.dto.js';
import { getJobSqlClient } from '../job-queue.js';
import { createBunSqlExecutor, sanitizeJobError } from '../postgres-job-queue.js';
import { claimDueTasksAndEnqueue } from './scheduled-task-claim.js';

export interface ScheduledTaskRunContext {
  readonly conversationId: string;
  readonly triggerMessageId: string;
  readonly agentRunId: string;
}

export interface ScheduledTaskRunExecutionRepository {
  claimDueTasksAndEnqueue(now?: Date, batchSize?: number): Promise<number>;
  claimRunForExecution(
    runId: string,
    userId: string,
    workspaceId: string,
    allowReclaimRunning: boolean,
  ): Promise<ScheduledTaskRunRecord | null>;
  findTaskById(
    taskId: string,
    userId: string,
    workspaceId: string,
  ): Promise<ScheduledTaskRecord | null>;
  ensureRunContext(params: {
    readonly run: ScheduledTaskRunRecord;
    readonly task: ScheduledTaskRecord;
    readonly safeMode: ScheduledTaskMode;
  }): Promise<ScheduledTaskRunContext>;
  countDraftsCreated(agentRunId: string, userId: string, workspaceId: string): Promise<number>;
  getAssistantSummary(agentRunId: string, userId: string, workspaceId: string): Promise<string | null>;
  finalizeSuccess(params: {
    readonly runId: string;
    readonly taskId: string;
    readonly userId: string;
    readonly workspaceId: string;
    readonly draftsCreated: number;
    readonly summary: string;
    readonly notifyOnComplete: boolean;
    readonly taskName: string;
    readonly waitingInput: boolean;
  }): Promise<void>;
  finalizeFailure(params: {
    readonly runId: string;
    readonly taskId: string;
    readonly userId: string;
    readonly workspaceId: string;
    readonly errorMessage: string;
    readonly maxFailures: number;
    readonly notifyOnFailure: boolean;
    readonly taskName: string;
  }): Promise<{ readonly autoPaused: boolean; readonly consecutiveFailures: number }>;
  finalizeCancelled(params: {
    readonly runId: string;
    readonly taskId: string;
    readonly userId: string;
    readonly workspaceId: string;
  }): Promise<void>;
}

const idRowSchema = z.object({ id: z.string() });
const countRowSchema = z.object({ count: z.union([z.number(), z.string()]).transform(Number) });
const summaryRowSchema = z.object({ content: z.string().nullable() });
const failureUpdateRowSchema = z.object({
  consecutive_failures: z.number().int().nonnegative(),
  status: z.string(),
});

function truncateSummary(text: string | null, fallback: string): string {
  const cleaned = (text ?? '').replace(/\s+/g, ' ').trim();
  if (cleaned === '') {
    return fallback;
  }
  return cleaned.length <= 1000 ? cleaned : `${cleaned.slice(0, 997)}...`;
}

export function createSupabaseScheduledTaskRunRepository(): ScheduledTaskRunExecutionRepository {
  return {
    claimDueTasksAndEnqueue,

    async claimRunForExecution(runId, userId, workspaceId, allowReclaimRunning) {
      const exec = createBunSqlExecutor(getJobSqlClient());
      const allowedStatuses = allowReclaimRunning ? `('queued', 'running')` : `('queued')`;
      const rows = await exec.query(
        `update public.scheduled_task_runs
         set status = 'running',
             started_at = coalesce(started_at, now())
         where id = $1
           and user_id = $2
           and workspace_id = $3
           and status in ${allowedStatuses}
         returning ${SCHEDULED_TASK_RUN_COLUMNS}`,
        [runId, userId, workspaceId],
      );
      if (rows[0] === undefined) {
        return null;
      }
      const parsed = scheduledTaskRunRowSchema.safeParse(rows[0]);
      return parsed.success ? parsed.data : null;
    },

    async findTaskById(taskId, userId, workspaceId) {
      const exec = createBunSqlExecutor(getJobSqlClient());
      const rows = await exec.query(
        `select ${SCHEDULED_TASK_COLUMNS}
         from public.scheduled_tasks
         where id = $1 and user_id = $2 and workspace_id = $3
         limit 1`,
        [taskId, userId, workspaceId],
      );
      if (rows[0] === undefined) {
        return null;
      }
      const parsed = scheduledTaskRowSchema.safeParse(rows[0]);
      return parsed.success ? parsed.data : null;
    },

    async ensureRunContext({ run, task, safeMode }) {
      const sql = getJobSqlClient();
      return sql.begin(async (tx) => {
        const txExec = createBunSqlExecutor(tx);

        if (run.conversation_id !== null && run.agent_run_id !== null) {
          const msgRows = await txExec.query(
            `select trigger_message_id as id from public.agent_runs
             where id = $1 and user_id = $2 and workspace_id = $3 limit 1`,
            [run.agent_run_id, run.user_id, run.workspace_id],
          );
          const parsedMsg = idRowSchema.safeParse(msgRows[0]);
          if (parsedMsg.success) {
            return {
              conversationId: run.conversation_id,
              triggerMessageId: parsedMsg.data.id,
              agentRunId: run.agent_run_id,
            };
          }
        }

        const convTitle = `[Jadwal] ${task.name}`.slice(0, 100);
        const convMeta = JSON.stringify({
          source: 'scheduled_task',
          task_id: task.id,
          scheduled_task_run_id: run.id,
        });
        const convRows = await txExec.query(
          `insert into public.conversations (user_id, workspace_id, title, status, metadata)
           values ($1, $2, $3, 'active', $4::jsonb)
           returning id`,
          [run.user_id, run.workspace_id, convTitle, convMeta],
        );
        const conversationId = idRowSchema.parse(convRows[0]).id;

        const messageMeta = JSON.stringify({
          source: 'scheduled_task',
          task_id: task.id,
          scheduled_task_run_id: run.id,
          mode: safeMode,
        });
        const msgRows = await txExec.query(
          `insert into public.chat_messages
             (conversation_id, user_id, workspace_id, role, content, parts, metadata, idempotency_key)
           values ($1, $2, $3, 'user', $4, $5::jsonb, $6::jsonb, $7)
           returning id`,
          [
            conversationId,
            run.user_id,
            run.workspace_id,
            task.prompt,
            JSON.stringify([{ type: 'text', text: task.prompt }]),
            messageMeta,
            `scheduled_task_msg:${run.id}`,
          ],
        );
        const triggerMessageId = idRowSchema.parse(msgRows[0]).id;

        const linkedSkillRows = await txExec.query(
          `select skill_id from public.scheduled_task_skills where task_id = $1`,
          [task.id],
        );
        const skillIds = linkedSkillRows
          .map((row) =>
            typeof row === 'object' && row !== null && 'skill_id' in row && typeof row.skill_id === 'string'
              ? row.skill_id
              : null,
          )
          .filter((id): id is string => id !== null);
        if (skillIds.length === 0 && task.skill_id !== null) {
          skillIds.push(task.skill_id);
        }
        for (const linkedSkillId of Array.from(new Set(skillIds))) {
          await txExec.query(
            `insert into public.chat_message_skills (message_id, skill_id)
             values ($1, $2)
             on conflict do nothing`,
            [triggerMessageId, linkedSkillId],
          );
        }

        const agentRows = await txExec.query(
          `insert into public.agent_runs
             (conversation_id, user_id, workspace_id, trigger_message_id, status, mode, idempotency_key, metadata)
           values ($1, $2, $3, $4, 'queued', $5, $6, $7::jsonb)
           returning id`,
          [
            conversationId,
            run.user_id,
            run.workspace_id,
            triggerMessageId,
            safeMode,
            `scheduled_task_agent:${run.id}`,
            JSON.stringify({
              source: 'scheduled_task',
              task_id: task.id,
              scheduled_task_run_id: run.id,
            }),
          ],
        );
        const agentRunId = idRowSchema.parse(agentRows[0]).id;

        await txExec.query(
          `update public.scheduled_task_runs
           set conversation_id = $2, agent_run_id = $3
           where id = $1`,
          [run.id, conversationId, agentRunId],
        );

        return { conversationId, triggerMessageId, agentRunId };
      });
    },

    async countDraftsCreated(agentRunId, userId, workspaceId) {
      const exec = createBunSqlExecutor(getJobSqlClient());
      const rows = await exec.query(
        `select count(*)::int as count
         from public.action_drafts
         where agent_run_id = $1 and user_id = $2 and workspace_id = $3`,
        [agentRunId, userId, workspaceId],
      );
      const parsed = countRowSchema.safeParse(rows[0]);
      return parsed.success ? parsed.data.count : 0;
    },

    async getAssistantSummary(agentRunId, userId, workspaceId) {
      const exec = createBunSqlExecutor(getJobSqlClient());
      const rows = await exec.query(
        `select m.content
         from public.agent_runs r
         left join public.chat_messages m on m.id = r.assistant_message_id
         where r.id = $1 and r.user_id = $2 and r.workspace_id = $3
         limit 1`,
        [agentRunId, userId, workspaceId],
      );
      const parsed = summaryRowSchema.safeParse(rows[0]);
      return parsed.success ? parsed.data.content : null;
    },

    async finalizeSuccess(params) {
      const sql = getJobSqlClient();
      const fallback = params.waitingInput
        ? 'Tugas terjadwal memerlukan tindak lanjut Anda di Chat AI.'
        : params.draftsCreated > 0
          ? `Selesai dengan ${params.draftsCreated} draf baru menunggu persetujuan.`
          : 'Tugas terjadwal selesai tanpa draf baru.';

      await sql.begin(async (tx) => {
        const txExec = createBunSqlExecutor(tx);
        const updatedRuns = await txExec.query(
          `update public.scheduled_task_runs
           set status = 'completed',
               drafts_created = $2,
               summary = $3,
               error_message = null,
               completed_at = now()
           where id = $1
             and user_id = $4
             and workspace_id = $5
             and status = 'running'
           returning id`,
          [
            params.runId,
            params.draftsCreated,
            params.summary !== '' ? params.summary : fallback,
            params.userId,
            params.workspaceId,
          ],
        );
        if (updatedRuns.length === 0) {
          return;
        }

        await txExec.query(
          `update public.scheduled_tasks
           set last_run_at = now(),
               last_status = 'completed',
               consecutive_failures = 0
           where id = $1 and user_id = $2 and workspace_id = $3`,
          [params.taskId, params.userId, params.workspaceId],
        );

        if (params.notifyOnComplete) {
          const title = params.waitingInput
            ? `Jadwal perlu tindak lanjut: ${params.taskName}`
            : `Jadwal selesai: ${params.taskName}`;
          const body = params.waitingInput
            ? 'Eksekusi terjadwal menunggu jawaban Anda di Chat AI.'
            : params.draftsCreated > 0
              ? `Agen membuat ${params.draftsCreated} draf baru. Tinjau di halaman Persetujuan.`
              : truncateSummary(params.summary, fallback);
          await txExec.query(
            `insert into public.notifications (user_id, workspace_id, channel, title, body)
             values ($1, $2, 'in_app', $3, $4)`,
            [params.userId, params.workspaceId, title.slice(0, 120), body.slice(0, 400)],
          );
        }

        await txExec.query(
          `insert into public.audit_logs (user_id, workspace_id, entity_type, entity_id, event, metadata)
           values ($1, $2, 'scheduled_task', $3, 'scheduled_task_run_completed', $4::jsonb)`,
          [
            params.userId,
            params.workspaceId,
            params.taskId,
            JSON.stringify({
              run_id: params.runId,
              drafts_created: params.draftsCreated,
              waiting_input: params.waitingInput,
            }),
          ],
        );
      });
    },

    async finalizeFailure(params) {
      const sql = getJobSqlClient();
      const safeError = sanitizeJobError(params.errorMessage, 500);

      return sql.begin(async (tx) => {
        const txExec = createBunSqlExecutor(tx);
        const updatedRuns = await txExec.query(
          `update public.scheduled_task_runs
           set status = 'failed',
               error_message = $2,
               completed_at = now()
           where id = $1
             and user_id = $3
             and workspace_id = $4
             and status = 'running'
           returning id`,
          [params.runId, safeError, params.userId, params.workspaceId],
        );
        if (updatedRuns.length === 0) {
          return { autoPaused: false, consecutiveFailures: 0 };
        }

        const taskRows = await txExec.query(
          `update public.scheduled_tasks
           set last_run_at = now(),
               last_status = 'failed',
               consecutive_failures = consecutive_failures + 1,
               status = case when consecutive_failures + 1 >= $4 then 'error' else status end,
               next_run_at = case when consecutive_failures + 1 >= $4 then null else next_run_at end
           where id = $1 and user_id = $2 and workspace_id = $3
           returning consecutive_failures, status`,
          [params.taskId, params.userId, params.workspaceId, params.maxFailures],
        );

        const parsedUpdate = failureUpdateRowSchema.safeParse(taskRows[0]);
        const consecutiveFailures = parsedUpdate.success ? parsedUpdate.data.consecutive_failures : 1;
        const autoPaused = parsedUpdate.success && parsedUpdate.data.status === 'error';

        if (params.notifyOnFailure || autoPaused) {
          const title = autoPaused
            ? `Jadwal dijeda otomatis: ${params.taskName}`
            : `Jadwal gagal: ${params.taskName}`;
          const body = autoPaused
            ? `Jadwal gagal ${consecutiveFailures} kali beruntun dan dijeda otomatis. Periksa riwayat eksekusi.`
            : safeError;
          await txExec.query(
            `insert into public.notifications (user_id, workspace_id, channel, title, body)
             values ($1, $2, 'in_app', $3, $4)`,
            [params.userId, params.workspaceId, title.slice(0, 120), body.slice(0, 400)],
          );
        }

        await txExec.query(
          `insert into public.audit_logs (user_id, workspace_id, entity_type, entity_id, event, metadata)
           values ($1, $2, 'scheduled_task', $3, 'scheduled_task_run_failed', $4::jsonb)`,
          [
            params.userId,
            params.workspaceId,
            params.taskId,
            JSON.stringify({
              run_id: params.runId,
              consecutive_failures: consecutiveFailures,
              auto_paused: autoPaused,
            }),
          ],
        );

        return { autoPaused, consecutiveFailures };
      });
    },

    async finalizeCancelled(params) {
      const sql = getJobSqlClient();
      await sql.begin(async (tx) => {
        const exec = createBunSqlExecutor(tx);
        const updatedRuns = await exec.query(
          `update public.scheduled_task_runs
           set status = 'cancelled', completed_at = now()
           where id = $1
             and user_id = $2
             and workspace_id = $3
             and status = 'running'
           returning id`,
          [params.runId, params.userId, params.workspaceId],
        );
        if (updatedRuns.length === 0) {
          return;
        }
        await exec.query(
          `update public.scheduled_tasks set last_run_at = now(), last_status = 'cancelled' where id = $1 and user_id = $2 and workspace_id = $3`,
          [params.taskId, params.userId, params.workspaceId],
        );
      });
    },
  };
}
