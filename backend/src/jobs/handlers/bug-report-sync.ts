import { z } from 'zod';
import { env } from '../../config/env.js';
import { renderEmailHtml } from '../../lib/email-layout.js';
import type { OutgoingEmailAttachment } from '../../lib/mailer.js';
import {
  createGithubIssue,
  GithubIssueError,
  type CreateGithubIssue,
} from '../../lib/github-issues.js';
import { sendDeveloperEmail, type SendEmail } from '../../lib/mailer.js';
import { sanitizeJobError } from '../postgres-job-queue.js';
import type { JobHandler } from '../worker-runner.js';
import type {
  BugReportSyncRepository,
  BugReportSyncRow,
  BugReportSyncScreenshot,
} from './bug-report-sync.dto.js';
import { createPostgresBugReportSyncRepository } from './bug-report-sync.repository.js';
import { parseEmail } from './send-email.content.js';

const payloadSchema = z.object({
  bug_report_id: z.uuid(),
  user_id: z.uuid(),
  workspace_id: z.uuid(),
});

const CONFIG_FAILURE_MESSAGE = 'Integrasi GitHub belum dikonfigurasi di server. Laporan tetap tersimpan.';
const EMAIL_FAILURE_MESSAGE =
  'Issue GitHub dibuat, tetapi notifikasi email ke developer gagal terkirim.';

export interface BugReportSyncHandlerDeps {
  readonly repo?: BugReportSyncRepository | undefined;
  readonly createIssue?: CreateGithubIssue | undefined;
  readonly send?: SendEmail | undefined;
  readonly token?: string | undefined;
  readonly repository?: string | undefined;
  readonly notifyEmail?: string | undefined;
}

function escapeMarkdownBlock(value: string): string {
  return value
    .replace(/\r\n?/g, '\n')
    .replace(/```/g, '`\u200b``')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/@(?=[A-Za-z0-9_-])/g, '@\u200b')
    .replace(/(!?\[[^\]]*\])\(/g, '$1\\(');
}

function issueTitle(report: BugReportSyncRow): string {
  return `[Laporan Bug] ${report.code}: ${report.title}`;
}

const CATEGORY_LABELS: Record<BugReportSyncRow['category'], string> = {
  ui: 'ui/ux',
  chat: 'chat',
  email: 'email',
  sync: 'sinkronisasi',
  other: 'lainnya',
};

const CATEGORY_GITHUB_LABELS: Record<BugReportSyncRow['category'], string> = {
  ui: 'ui/ux',
  chat: 'bug',
  email: 'bug',
  sync: 'bug',
  other: 'bug',
};

function base64FromBytes(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let index = 0; index < bytes.length; index += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize));
  }
  return btoa(binary);
}

function buildIssueBody(report: BugReportSyncRow): string {
  const lines = [
    `**${report.code}**`,
    '',
    '### Deskripsi bug',
    '',
    escapeMarkdownBlock(report.description),
    '',
    '---',
    `- Kode laporan: \`${report.code}\``,
    `- Kategori: ${CATEGORY_LABELS[report.category]}`,
    `- ID permintaan: \`${report.request_id}\``,
    `- Dilaporkan: ${report.created_at}`,
  ];
  if (report.page_url !== null) {
    lines.push(`- Halaman: \`${report.page_url.replace(/`/g, '')}\``);
  }
  if (report.user_agent !== null) {
    lines.push(`- User agent: \`${report.user_agent.replace(/`/g, '')}\``);
  }
  if (report.screenshot_file_name !== null) {
    lines.push(`- Lampiran screenshot: \`${report.screenshot_file_name.replace(/`/g, '')}\` (lihat email notifikasi developer)`);
  }
  lines.push('- Dilaporkan melalui halaman Laporkan Bug di aplikasi Artha.');
  return lines.join('\n');
}

function buildDeveloperEmail(
  report: BugReportSyncRow,
  issueUrl: string,
  attachedScreenshotFileName: string | null,
): {
  readonly subject: string;
  readonly text: string;
} {
  const subject = issueTitle(report);
  return {
    subject,
    text: [
      `Laporan bug ${report.code} sudah dibuat sebagai issue GitHub.`,
      '',
      `Judul: ${report.title}`,
      `Kategori: ${CATEGORY_LABELS[report.category]}`,
      `Kode laporan: ${report.code}`,
      `ID permintaan: ${report.request_id}`,
      `Issue GitHub: ${issueUrl}`,
      `Dilaporkan: ${report.created_at}`,
      ...(report.page_url !== null ? [`Halaman: ${report.page_url}`] : []),
      ...(attachedScreenshotFileName !== null
        ? [`Lampiran screenshot: ${attachedScreenshotFileName} (terlampir di email ini)`]
        : report.screenshot_file_name !== null
          ? [`Lampiran screenshot: ${report.screenshot_file_name} (belum dapat dilampirkan)`]
          : []),
      '',
      'Deskripsi:',
      report.description,
    ].join('\n'),
  };
}

function isConfigError(error: unknown): boolean {
  return (
    error instanceof GithubIssueError &&
    (error.code === 'missing_token' || error.code === 'invalid_repository')
  );
}

function isRetryableGithubError(error: unknown): boolean {
  if (!(error instanceof GithubIssueError)) {
    return false;
  }
  if (error.code === 'network_error') {
    return true;
  }
  return (
    error.code === 'github_error' &&
    (error.status === 429 || (error.status !== null && error.status >= 500))
  );
}

export function parseNotifyEmails(raw: string): string[] {
  const recipients: string[] = [];
  for (const part of raw.split(',')) {
    const email = parseEmail(part.trim());
    if (email !== undefined && !recipients.includes(email)) {
      recipients.push(email);
    }
  }
  return recipients;
}

export function createBugReportSyncJobHandler(
  deps: BugReportSyncHandlerDeps = {},
): JobHandler {
  const repo = deps.repo ?? createPostgresBugReportSyncRepository();
  const createIssue = deps.createIssue ?? createGithubIssue;
  const send = deps.send ?? sendDeveloperEmail;
  const token = deps.token ?? env.githubToken;
  const repository = deps.repository ?? env.githubBugRepository;
  const notifyEmail = deps.notifyEmail ?? env.bugReportNotifyEmail;

  return async ({ job, workerId, signal }) => {
    const parsed = payloadSchema.safeParse(job.payload);
    if (!parsed.success) {
      throw new Error('Invalid bug_report_sync job payload.');
    }
    const { bug_report_id: reportId, user_id: userId, workspace_id: workspaceId } =
      parsed.data;

    const report = await repo.findReport(reportId, userId, workspaceId);
    if (report === null || report.already_synced || report.github_issue_url !== null) {
      return;
    }

    await repo.updateProgress(job.id, workerId, 30);
    await repo.markSyncing(reportId, userId, workspaceId);
    signal.throwIfAborted();

    let issue: { readonly number: number; readonly url: string };
    try {
      const created = await createIssue({
        token,
        repository,
        title: issueTitle(report),
        body: buildIssueBody(report),
        labels: [CATEGORY_GITHUB_LABELS[report.category]],
      });
      issue = { number: created.number, url: created.html_url };
    } catch (error: unknown) {
      if (isConfigError(error)) {
        await repo.markFailed(reportId, userId, workspaceId, CONFIG_FAILURE_MESSAGE);
        return;
      }
      if (isRetryableGithubError(error) && !signal.aborted && job.attempts < job.max_attempts) {
        await repo.markQueued(reportId, userId, workspaceId);
        throw error;
      }
      console.error(
        JSON.stringify({
          timestamp: new Date().toISOString(),
          level: 'error',
          scope: 'bug_report_sync',
          event: 'github_issue_failed',
          bug_report_id: reportId,
          request_id: report.request_id,
          error: sanitizeJobError(error),
        }),
      );
      await repo.markFailed(
        reportId,
        userId,
        workspaceId,
        'Issue GitHub belum berhasil dibuat. Tim Artha sudah menerima laporan ini.',
      );
      return;
    }

    await repo.markSynced(reportId, userId, workspaceId, issue);
    await repo.updateProgress(job.id, workerId, 80);
    signal.throwIfAborted();

    const recipients = parseNotifyEmails(notifyEmail);
    if (recipients.length === 0) {
      return;
    }
    let screenshot: BugReportSyncScreenshot | null = null;
    if (
      report.screenshot_path !== null &&
      report.screenshot_file_name !== null &&
      report.screenshot_mime_type !== null &&
      report.screenshot_file_size !== null
    ) {
      const bytes = await repo.downloadScreenshot(report.screenshot_path);
      if (bytes !== null) {
        screenshot = {
          bytes,
          mimeType: report.screenshot_mime_type,
          fileName: report.screenshot_file_name,
          fileSize: report.screenshot_file_size,
        };
      } else {
        console.error(
          JSON.stringify({
            timestamp: new Date().toISOString(),
            level: 'error',
            scope: 'bug_report_sync',
            event: 'screenshot_download_failed',
            bug_report_id: reportId,
            request_id: report.request_id,
          }),
        );
      }
    }
    const content = buildDeveloperEmail(
      report,
      issue.url,
      screenshot !== null ? screenshot.fileName : null,
    );
    const attachment: OutgoingEmailAttachment | null =
      screenshot === null
        ? null
        : {
            filename: screenshot.fileName,
            content: base64FromBytes(screenshot.bytes),
            contentType: screenshot.mimeType,
          };
    let failedCount = 0;
    const attachmentLabel =
      screenshot !== null
        ? `${screenshot.fileName} (terlampir)`
        : report.screenshot_file_name !== null
          ? `${report.screenshot_file_name} (belum dapat dilampirkan)`
          : null;
    const emailDetails = [
      { label: 'Kode Laporan', value: report.code, tone: 'accent' as const, mono: true },
      { label: 'Kategori', value: CATEGORY_LABELS[report.category] },
      { label: 'Dilaporkan', value: report.created_at },
      ...(report.page_url !== null
        ? [
            {
              label: 'Halaman',
              value: report.page_url,
              href:
                report.page_url.startsWith('http://') || report.page_url.startsWith('https://')
                  ? report.page_url
                  : undefined,
            },
          ]
        : []),
      ...(attachmentLabel !== null ? [{ label: 'Lampiran', value: attachmentLabel }] : []),
    ];
    for (const [index, to] of recipients.entries()) {
      try {
        await send({
          to,
          fromName: 'Artha',
          subject: content.subject,
          text: content.text,
          html: renderEmailHtml({
            sender: 'Artha',
            badge: 'Laporan Bug',
            title: report.title,
            subtitle: `Laporan bug ${report.code} sudah dibuat sebagai issue GitHub.`,
            details: emailDetails,
            textHeading: 'Deskripsi',
            text: report.description,
            action: {
              label: `Buka Issue GitHub #${issue.number}`,
              href: issue.url,
            },
            footerNote: `ID Permintaan: ${report.request_id}`,
          }),
          messageKey: `${job.id}:${index}`,
          ...(attachment === null ? {} : { attachments: [attachment] }),
        });
      } catch (error: unknown) {
        failedCount += 1;
        console.error(
          JSON.stringify({
            timestamp: new Date().toISOString(),
            level: 'error',
            scope: 'bug_report_sync',
            event: 'developer_email_failed',
            bug_report_id: reportId,
            request_id: report.request_id,
            error: sanitizeJobError(error),
          }),
        );
      }
    }
    if (failedCount > 0) {
      await repo.markEmailWarning(reportId, userId, workspaceId, EMAIL_FAILURE_MESSAGE);
    }
  };
}
