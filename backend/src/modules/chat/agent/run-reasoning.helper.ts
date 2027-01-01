import { sanitizeJobError } from '../../../jobs/postgres-job-queue.js';
import { stripControlAndBidiChars } from '../../skills/skills.request.js';

export const DEFAULT_REASONING_MAX_CHARS = 1000;

export function sanitizeReasoningText(
  raw: string,
  maxChars = DEFAULT_REASONING_MAX_CHARS,
): string | null {
  const safeLimit = Math.max(16, Math.trunc(maxChars));
  const rawLines = raw.replace(/\r\n?/g, '\n').split('\n');
  const scrubbedLines: string[] = [];

  for (const rawLine of rawLines) {
    const cleanedLine = stripControlAndBidiChars(rawLine.replace(/\t/g, ' '), false).trim();
    if (cleanedLine === '') {
      scrubbedLines.push('');
      continue;
    }
    const scrubbed = sanitizeJobError(cleanedLine, safeLimit);
    if (scrubbed === 'Job execution failed.') {
      continue;
    }
    scrubbedLines.push(scrubbed);
  }

  const normalized = scrubbedLines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  if (normalized === '') {
    return null;
  }

  if (normalized.length <= safeLimit) {
    return normalized;
  }

  return `${normalized.slice(0, safeLimit - 3).trimEnd()}...`;
}
