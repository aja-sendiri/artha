export interface CreateGithubIssueInput {
  readonly token: string;
  readonly repository: string;
  readonly title: string;
  readonly body: string;
  readonly labels?: readonly string[] | undefined;
}

export interface GithubIssue {
  readonly number: number;
  readonly html_url: string;
}

export class GithubIssueError extends Error {
  readonly status: number | null;
  readonly code: string;

  constructor(message: string, status: number | null, code: string) {
    super(message);
    this.name = 'GithubIssueError';
    this.status = status;
    this.code = code;
  }
}

export type CreateGithubIssue = (input: CreateGithubIssueInput) => Promise<GithubIssue>;

const GITHUB_API_BASE_URL = 'https://api.github.com';
const GITHUB_TIMEOUT_MS = 15_000;
const GITHUB_TITLE_MAX = 256;
const REPOSITORY_PATTERN = /^[A-Za-z0-9_-][A-Za-z0-9_.-]*\/[A-Za-z0-9_.-]+$/;

function isValidRepository(repository: string): boolean {
  if (!REPOSITORY_PATTERN.test(repository)) {
    return false;
  }
  const [owner, name] = repository.split('/');
  if (owner === undefined || name === undefined) {
    return false;
  }
  return !/^\.+$/.test(owner) && !/^\.+$/.test(name);
}

export const createGithubIssue: CreateGithubIssue = async (input) => {
  if (input.token === '') {
    throw new GithubIssueError('Token GitHub belum dikonfigurasi di server.', null, 'missing_token');
  }
  if (!isValidRepository(input.repository)) {
    throw new GithubIssueError('Repositori GitHub tidak valid.', null, 'invalid_repository');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), GITHUB_TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch(`${GITHUB_API_BASE_URL}/repos/${input.repository}/issues`, {
      method: 'POST',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${input.token}`,
        'Content-Type': 'application/json',
        'User-Agent': 'artha-bug-reporter',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      body: JSON.stringify({
        title: input.title.slice(0, GITHUB_TITLE_MAX),
        body: input.body,
        ...(input.labels !== undefined && input.labels.length > 0
          ? { labels: input.labels }
          : {}),
      }),
      signal: controller.signal,
    });
  } catch {
    throw new GithubIssueError('Tidak dapat terhubung ke GitHub.', null, 'network_error');
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    let detail = '';
    try {
      const payload: unknown = await response.json();
      if (
        typeof payload === 'object' &&
        payload !== null &&
        'message' in payload &&
        typeof payload.message === 'string'
      ) {
        detail = payload.message.slice(0, 200);
      }
    } catch {
      detail = '';
    }
    throw new GithubIssueError(
      `GitHub menolak pembuatan issue (status ${response.status})${detail !== '' ? `: ${detail}` : '.'}`,
      response.status,
      'github_error',
    );
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new GithubIssueError('Respons GitHub tidak dapat dibaca.', response.status, 'invalid_response');
  }

  if (
    typeof payload !== 'object' ||
    payload === null ||
    !('number' in payload) ||
    typeof payload.number !== 'number' ||
    !Number.isInteger(payload.number) ||
    payload.number <= 0 ||
    !('html_url' in payload) ||
    typeof payload.html_url !== 'string' ||
    !payload.html_url.startsWith('https://github.com/')
  ) {
    throw new GithubIssueError('Respons GitHub tidak sesuai format.', response.status, 'invalid_response');
  }

  return { number: payload.number, html_url: payload.html_url };
};
