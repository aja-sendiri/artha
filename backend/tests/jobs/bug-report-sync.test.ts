import { describe, expect, test } from 'bun:test';
import type { JobRecord } from '../../src/jobs/job-queue.dto.js';
import type {
  BugReportSyncRepository,
  BugReportSyncRow,
} from '../../src/jobs/handlers/bug-report-sync.dto.js';
import {
  createBugReportSyncJobHandler,
  parseNotifyEmails,
} from '../../src/jobs/handlers/bug-report-sync.js';
import { createGithubIssue, GithubIssueError, type GithubIssue } from '../../src/lib/github-issues.js';
import type { OutgoingEmail } from '../../src/lib/mailer.js';

const USER = '11111111-1111-4111-8111-111111111111';
const WS = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const REPORT_ID = '70000000-0000-4000-8000-000000000001';
const JOB_ID = '80000000-0000-4000-8000-000000000001';

function makeReport(overrides: Partial<BugReportSyncRow> = {}): BugReportSyncRow {
  return {
    id: REPORT_ID,
    code: 'BUG-00001',
    title: 'Tombol simpan tidak merespons',
    description: 'Saat menekan simpan, halaman tidak berubah.',
    category: 'ui',
    page_url: 'http://localhost:5173/approvals',
    user_agent: 'Mozilla/5.0 Test',
    status: 'queued',
    request_id: 'req-123',
    github_issue_number: null,
    github_issue_url: null,
    screenshot_path: null,
    screenshot_file_name: null,
    screenshot_mime_type: null,
    screenshot_file_size: null,
    already_synced: false,
    created_at: '2026-12-30T10:00:00.000Z',
    synced_at: null,
    ...overrides,
  };
}

function makeJob(overrides: Partial<JobRecord> = {}): JobRecord {
  return {
    id: JOB_ID,
    job_type: 'bug_report_sync',
    workspace_id: WS,
    payload: { bug_report_id: REPORT_ID, user_id: USER, workspace_id: WS },
    idempotency_key: `bug_report_sync:${REPORT_ID}`,
    status: 'running',
    attempts: 1,
    max_attempts: 3,
    run_after: '2026-12-30T10:00:00.000Z',
    locked_at: '2026-12-30T10:00:00.000Z',
    locked_until: '2026-12-30T10:02:00.000Z',
    worker_id: 'worker-1',
    last_error: null,
    created_at: '2026-12-30T10:00:00.000Z',
    updated_at: '2026-12-30T10:00:00.000Z',
    ...overrides,
  };
}

function setup(report: BugReportSyncRow | null = makeReport()) {
  const state = {
    report,
    synced: [] as Array<{ number: number; url: string }>,
    failed: [] as string[],
    emailWarnings: [] as string[],
    queued: 0,
    syncing: 0,
    screenshotBytes: null as Uint8Array | null,
  };
  const repo: BugReportSyncRepository = {
    async findReport() {
      return state.report;
    },
    async markSyncing() {
      state.syncing += 1;
    },
    async markSynced(_id, _userId, _ws, issue) {
      state.synced.push(issue);
      if (state.report !== null) {
        state.report = {
          ...state.report,
          status: 'synced',
          github_issue_number: issue.number,
          github_issue_url: issue.url,
          already_synced: true,
        };
      }
    },
    async markFailed(_id, _userId, _ws, message) {
      state.failed.push(message);
    },
    async markEmailWarning(_id, _userId, _ws, message) {
      state.emailWarnings.push(message);
    },
    async markQueued() {
      state.queued += 1;
    },
    async downloadScreenshot() {
      return state.screenshotBytes;
    },
    async updateProgress() {},
  };
  return { state, repo };
}

const CONTEXT = { workerId: 'worker-1', signal: new AbortController().signal };

describe('createGithubIssue', () => {
  test('posts the issue to the GitHub API and parses the response', async () => {
    const originalFetch = globalThis.fetch;
    let seenUrl = '';
    let seenInit: RequestInit | undefined;
    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      seenUrl = String(url);
      seenInit = init;
      return new Response(
        JSON.stringify({ number: 12, html_url: 'https://github.com/aja-sendiri/artha/issues/12' }),
        { status: 201, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch;

    try {
      const issue = await createGithubIssue({
        token: 'ghp_test',
        repository: 'aja-sendiri/artha',
        title: 'Judul',
        body: 'Isi',
      });
      expect(issue).toEqual({ number: 12, html_url: 'https://github.com/aja-sendiri/artha/issues/12' });
      expect(seenUrl).toBe('https://api.github.com/repos/aja-sendiri/artha/issues');
      const headers = seenInit?.headers as Record<string, string>;
      expect(headers.Authorization).toBe('Bearer ghp_test');
      expect(headers.Accept).toBe('application/vnd.github+json');
      expect(JSON.parse(String(seenInit?.body))).toEqual({ title: 'Judul', body: 'Isi' });
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  test('rejects missing token, invalid repository, non-2xx, and unsafe response URLs', async () => {
    await expect(
      createGithubIssue({ token: '', repository: 'aja-sendiri/artha', title: 'a', body: 'b' }),
    ).rejects.toMatchObject({ code: 'missing_token' });
    await expect(
      createGithubIssue({ token: 'x', repository: 'not a repo', title: 'a', body: 'b' }),
    ).rejects.toMatchObject({ code: 'invalid_repository' });

    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ message: 'Bad credentials' }), { status: 401 })) as typeof fetch;
    try {
      const error = await createGithubIssue({
        token: 'x',
        repository: 'aja-sendiri/artha',
        title: 'a',
        body: 'b',
      }).catch((err: unknown) => err);
      expect(error).toBeInstanceOf(GithubIssueError);
      expect((error as GithubIssueError).status).toBe(401);
    } finally {
      globalThis.fetch = originalFetch;
    }

    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({ number: 1, html_url: 'javascript:alert(1)' }),
        { status: 201 },
      )) as typeof fetch;
    try {
      await expect(
        createGithubIssue({ token: 'x', repository: 'aja-sendiri/artha', title: 'a', body: 'b' }),
      ).rejects.toMatchObject({ code: 'invalid_response' });
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

describe('bug_report_sync job handler', () => {
  test('parses comma-separated notify emails, trims, dedupes, and drops invalid entries', () => {
    expect(parseNotifyEmails(' dev@example.com , ops@example.com,dev@example.com, ')).toEqual([
      'dev@example.com',
      'ops@example.com',
    ]);
    expect(parseNotifyEmails('bukan-email, @@@')).toEqual([]);
    expect(parseNotifyEmails('')).toEqual([]);
  });

  test('creates the issue, marks synced, and emails every developer', async () => {
    const { state, repo } = setup();
    const sent: OutgoingEmail[] = [];
    const created: Array<{ title: string; body: string; repository: string; labels?: readonly string[] | undefined }> = [];
    const handler = createBugReportSyncJobHandler({
      repo,
      token: 'ghp_test',
      repository: 'aja-sendiri/artha',
      notifyEmail: 'dev@example.com, ops@example.com',
      createIssue: async (input): Promise<GithubIssue> => {
        created.push({ title: input.title, body: input.body, repository: input.repository, labels: input.labels });
        return { number: 12, html_url: 'https://github.com/aja-sendiri/artha/issues/12' };
      },
      send: async (email) => {
        sent.push(email);
        return 'msg-1';
      },
    });

    await handler({ ...CONTEXT, job: makeJob() });

    expect(created).toHaveLength(1);
    expect(created[0]?.title).toBe('[Laporan Bug] BUG-00001: Tombol simpan tidak merespons');
    expect(created[0]?.body).toContain('Saat menekan simpan, halaman tidak berubah.');
    expect(created[0]?.body).toContain('req-123');
    expect(created[0]?.body).toContain('Kategori: ui/ux');
    expect(created[0]?.body).toContain('Halaman: `http://localhost:5173/approvals`');
    expect(created[0]?.body).toContain('User agent: `Mozilla/5.0 Test`');
    expect(created[0]?.labels).toEqual(['ui/ux']);
    expect(state.synced).toEqual([{ number: 12, url: 'https://github.com/aja-sendiri/artha/issues/12' }]);
    expect(sent).toHaveLength(2);
    expect(sent.map((email) => email.to)).toEqual(['dev@example.com', 'ops@example.com']);
    expect(sent[0]?.messageKey).not.toBe(sent[1]?.messageKey);
    expect(sent[0]?.subject).toContain('BUG-00001');
    expect(sent[0]?.text).toContain('https://github.com/aja-sendiri/artha/issues/12');
  });

  test('marks failed without retry when GitHub is not configured', async () => {
    const { state, repo } = setup();
    const handler = createBugReportSyncJobHandler({
      repo,
      token: '',
      send: async () => 'msg',
    });

    await handler({ ...CONTEXT, job: makeJob() });

    expect(state.failed).toEqual(['Integrasi GitHub belum dikonfigurasi di server. Laporan tetap tersimpan.']);
    expect(state.synced).toHaveLength(0);
  });

  test('requeues on retryable failure and marks failed on the last attempt', async () => {
    const { state, repo } = setup();
    const handler = createBugReportSyncJobHandler({
      repo,
      token: 'ghp_test',
      createIssue: async () => {
        throw new GithubIssueError('GitHub menolak pembuatan issue (status 502).', 502, 'github_error');
      },
      send: async () => 'msg',
    });

    await expect(handler({ ...CONTEXT, job: makeJob({ attempts: 1 }) })).rejects.toBeInstanceOf(
      GithubIssueError,
    );
    expect(state.queued).toBe(1);
    expect(state.failed).toHaveLength(0);

    await handler({ ...CONTEXT, job: makeJob({ attempts: 3 }) });
    expect(state.failed).toHaveLength(1);
    expect(state.failed[0]).toContain('Issue GitHub belum berhasil dibuat');
  });

  test('skips already synced reports and keeps sync when email fails', async () => {
    const sorted = setup(makeReport({ already_synced: true, github_issue_url: 'https://github.com/aja-sendiri/artha/issues/9' }));
    let issueCalls = 0;
    const handler = createBugReportSyncJobHandler({
      repo: sorted.repo,
      token: 'ghp_test',
      createIssue: async () => {
        issueCalls += 1;
        return { number: 1, html_url: 'https://github.com/aja-sendiri/artha/issues/1' };
      },
      send: async () => 'msg',
    });
    await handler({ ...CONTEXT, job: makeJob() });
    expect(issueCalls).toBe(0);

    const emailFail = setup();
    const delivered: string[] = [];
    const handler2 = createBugReportSyncJobHandler({
      repo: emailFail.repo,
      token: 'ghp_test',
      notifyEmail: 'bad@example.com, ok@example.com',
      createIssue: async () => ({ number: 12, html_url: 'https://github.com/aja-sendiri/artha/issues/12' }),
      send: async (email) => {
        if (email.to === 'bad@example.com') {
          throw new Error('smtp down');
        }
        delivered.push(email.to);
        return 'msg';
      },
    });
    await handler2({ ...CONTEXT, job: makeJob() });
    expect(emailFail.state.synced).toHaveLength(1);
    expect(delivered).toEqual(['ok@example.com']);
    expect(emailFail.state.emailWarnings).toEqual([
      'Issue GitHub dibuat, tetapi notifikasi email ke developer gagal terkirim.',
    ]);
    expect(emailFail.state.failed).toHaveLength(0);
  });

  test('does not retry non-retryable GitHub client errors', async () => {
    const { state, repo } = setup();
    const handler = createBugReportSyncJobHandler({
      repo,
      token: 'ghp_test',
      createIssue: async () => {
        throw new GithubIssueError('GitHub menolak pembuatan issue (status 422).', 422, 'github_error');
      },
      send: async () => 'msg',
    });

    await handler({ ...CONTEXT, job: makeJob({ attempts: 1 }) });
    expect(state.queued).toBe(0);
    expect(state.failed).toHaveLength(1);
  });

  test('attaches the screenshot to every developer email and mentions it in the issue body', async () => {
    const { repo } = setup(
      makeReport({
        screenshot_path: `${USER}/${WS}/shot.png`,
        screenshot_file_name: 'tangkapan layar.png',
        screenshot_mime_type: 'image/png',
        screenshot_file_size: 4,
      }),
    );
    const downloaded: string[] = [];
    const sent: Array<{ to: string; attachments?: readonly { filename: string; content: string; contentType: string }[] | undefined }> = [];
    const handler = createBugReportSyncJobHandler({
      repo: {
        ...repo,
        async downloadScreenshot(path) {
          downloaded.push(path);
          return new Uint8Array([1, 2, 3, 4]);
        },
      },
      token: 'ghp_test',
      notifyEmail: 'dev@example.com, ops@example.com',
      createIssue: async (input) => {
        expect(input.body).toContain('Lampiran screenshot');
        expect(input.body).toContain('tangkapan layar.png');
        return { number: 12, html_url: 'https://github.com/aja-sendiri/artha/issues/12' };
      },
      send: async (email) => {
        sent.push({ to: email.to, attachments: email.attachments });
        return 'msg';
      },
    });

    await handler({ ...CONTEXT, job: makeJob() });

    expect(downloaded).toEqual([`${USER}/${WS}/shot.png`]);
    expect(sent).toHaveLength(2);
    expect(sent[0]?.attachments).toEqual([
      { filename: 'tangkapan layar.png', content: 'AQIDBA==', contentType: 'image/png' },
    ]);
    expect(sent[1]?.attachments).toEqual(sent[0]?.attachments);
  });

  test('still emails developers without an attachment when the screenshot download fails', async () => {
    const { repo, state } = setup(
      makeReport({
        screenshot_path: `${USER}/${WS}/missing.png`,
        screenshot_file_name: 'missing.png',
        screenshot_mime_type: 'image/png',
        screenshot_file_size: 4,
      }),
    );
    state.screenshotBytes = null;
    const sent: Array<{ to: string; attachments?: unknown; text: string }> = [];
    const handler = createBugReportSyncJobHandler({
      repo,
      token: 'ghp_test',
      notifyEmail: 'dev@example.com',
      createIssue: async () => ({ number: 12, html_url: 'https://github.com/aja-sendiri/artha/issues/12' }),
      send: async (email) => {
        sent.push({ to: email.to, attachments: email.attachments, text: email.text });
        return 'msg';
      },
    });

    await handler({ ...CONTEXT, job: makeJob() });

    expect(sent).toHaveLength(1);
    expect(sent[0]?.attachments).toBeUndefined();
    expect(sent[0]?.text).toContain('missing.png');
    expect(sent[0]?.text).not.toContain('terlampir di email ini');
    expect(sent[0]?.text).toContain('belum dapat dilampirkan');
  });

  test('escapes HTML, links, mentions, and fences in the issue body', async () => {
    const { repo } = setup(
      makeReport({
        description:
          'Lihat ![x](https://evil.test/a.png) dan [klik](https://evil.test) @team <script>alert(1)</script> ```kode```',
        page_url: 'http://localhost:5173/bug-report`injected',
        user_agent: 'Mozilla/5.0 ` @team <img src=x>',
      }),
    );
    let body = '';
    const handler = createBugReportSyncJobHandler({
      repo,
      token: 'ghp_test',
      createIssue: async (input) => {
        body = input.body;
        return { number: 1, html_url: 'https://github.com/aja-sendiri/artha/issues/1' };
      },
      send: async () => 'msg',
    });
    await handler({ ...CONTEXT, job: makeJob() });
    expect(body).not.toContain('<script>');
    expect(body).toContain('&lt;script&gt;');
    expect(body).not.toContain('](https://evil.test');
    expect(body).not.toContain('](https://evil.test/a.png)');
    expect(body).toContain(']\\(https://evil.test');
    expect(body).toContain(']\\(https://evil.test/a.png)');
    expect(body).toContain('@\u200bteam');
    expect(body).toContain('`\u200b``');
    expect(body).toContain('- Halaman: `http://localhost:5173/bug-reportinjected`');
    expect(body).toContain('- User agent: `Mozilla/5.0  @team <img src=x>`');
  });
});
