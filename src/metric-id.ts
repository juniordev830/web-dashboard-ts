/** Shared runtime identifier contract for metrics and alert rules. */
export function metricIdentifier(value: unknown, name = 'Metric id'): string {
  if (typeof value !== 'string' || !value.trim() || value.length > 120) {
    throw new RangeError(`${name} must be a non-empty string up to 120 characters`);
  }
  if (/[\u0000-\u001F\u007F\u202A-\u202E\u2066-\u2069]/u.test(value)) {
    throw new RangeError(`${name} contains control characters`);
  }
  return value.trim();
}

/** Retain locale order, breaking ties without treating distinct IDs as equal. */
export function compareMetricIdentifiers(a: string, b: string): number {
  return a.localeCompare(b) || (a < b ? -1 : a > b ? 1 : 0);
}
