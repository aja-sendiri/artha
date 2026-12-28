export interface SkillTagOption {
  readonly value: string;
  readonly label: string;
  readonly slug?: string;
  readonly description?: string;
}

export function formatSkillCommand(option: Pick<SkillTagOption, 'label' | 'slug'>): string {
  const raw = (option.slug ?? '').trim().replace(/^\/+/, '');
  return raw !== '' ? `/${raw}` : option.label;
}

export function filterSkillTagSuggestions(
  options: readonly SkillTagOption[],
  selectedValues: readonly string[],
  query: string,
): SkillTagOption[] {
  const trimmed = query.trim().toLowerCase();
  if (trimmed === '') return [];
  const commandQuery = trimmed.replace(/^\/+/, '');
  const selectedSet = new Set(selectedValues);
  return options.filter((option) => {
    if (selectedSet.has(option.value)) return false;
    if (commandQuery === '') return trimmed.startsWith('/');
    const slug = (option.slug ?? '').trim().toLowerCase().replace(/^\/+/, '');
    return slug.includes(commandQuery);
  });
}
