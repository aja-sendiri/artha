const THOUSANDS_PATTERN = /^[1-9]\d{0,2}(\.\d{3})+(,\d{1,2})?$/;
const PLAIN_PATTERN = /^\d+([.,]\d{1,2})?$/;

export function parseAmount(raw: string): number | null {
  const text = raw.trim();
  if (THOUSANDS_PATTERN.test(text)) {
    return Number(text.replaceAll('.', '').replace(',', '.'));
  }
  return PLAIN_PATTERN.test(text) ? Number(text.replace(',', '.')) : null;
}

export function formatAmount(value: number): string {
  return new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 }).format(value);
}

export function matchesSearch(
  query: string,
  values: readonly (string | null | undefined)[],
): boolean {
  const needle = query.trim().toLowerCase();
  return values.some((value) => (value ?? '').toLowerCase().includes(needle));
}
