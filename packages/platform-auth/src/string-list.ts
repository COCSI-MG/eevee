/** Keeps unique, non-empty strings; any non-array input becomes an empty list. */
export function uniqueNonEmptyStrings(values: unknown): string[] {
  if (!Array.isArray(values)) {
    return [];
  }
  const strings = values.filter(
    (value): value is string => typeof value === 'string' && value.length > 0,
  );
  return [...new Set(strings)];
}
