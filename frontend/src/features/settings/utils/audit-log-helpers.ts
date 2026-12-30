export function resolveAuditLogSubject(entry: {
  readonly draft_title: string | null;
  readonly metadata: Record<string, unknown>;
}): string {
  if (typeof entry.draft_title === 'string' && entry.draft_title.trim() !== '') {
    return entry.draft_title;
  }
  if (typeof entry.metadata.title === 'string' && entry.metadata.title.trim() !== '') {
    return entry.metadata.title;
  }
  if (typeof entry.metadata.name === 'string' && entry.metadata.name.trim() !== '') {
    return entry.metadata.name;
  }
  return '';
}
