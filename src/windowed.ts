import { MetricSample, parseTimestamp } from './trends';
import { interpolateFinite } from './statistics';
import { compareMetricIdentifiers, metricIdentifier } from './metric-id';

export interface MetricWindow {
  metricId: string;
  start: string;
  windowMinutes: number;
  samples: number;
  min: number;
  max: number;
  mean: number;
}

/** A returned window with its actual, exclusive upper bound in UTC. */
export interface BoundedMetricWindow extends MetricWindow {
  endExclusive: string;
}

const UTC_DAY_MS = 86_400_000;

/**
 * Aggregate timestamped metrics into UTC-aligned buckets of 1-1440 minutes.
 * No I/O, mutation, locale-dependent dates, or unbounded accumulation.
 */
export function bucketMetricSamples(
  samples: readonly MetricSample[], windowMinutes = 60
): BoundedMetricWindow[] {
  if (!Array.isArray(samples)) throw new TypeError('Samples must be an array');
  if (samples.length > 100_000) throw new RangeError('At most 100000 samples');
  if (!Number.isSafeInteger(windowMinutes) || windowMinutes < 1 || windowMinutes > 1440) {
    throw new RangeError('windowMinutes must be an integer between 1 and 1440');
  }
  const width = windowMinutes * 60_000;
  const groups = new Map<string, Map<number, {
    samples: number; min: number; max: number; mean: number;
  }>>();
  const seen = new Map<string, Set<number>>();

  for (const sample of samples) {
    const metricId = metricIdentifier(sample?.metricId, 'Sample metricId');
    if (typeof sample.value !== 'number' || !Number.isFinite(sample.value)) {
      throw new RangeError('Sample value must be a finite number');
    }
    const time = parseTimestamp(sample.timestamp);
    const used = seen.get(metricId) ?? new Set<number>();
    if (used.has(time)) throw new RangeError('Duplicate timestamp for metric ' + metricId);
    used.add(time);
    seen.set(metricId, used);

    // Anchor every window to the current UTC calendar day. For windows that
    // do not divide 24 hours evenly (e.g. 7 minutes), the final bucket is
    // shorter instead of leaking samples into the next UTC day.
    const startOfUtcDay = Math.floor(time / UTC_DAY_MS) * UTC_DAY_MS;
    const start = startOfUtcDay +
      Math.floor((time - startOfUtcDay) / width) * width;
    const metricGroups = groups.get(metricId) ?? new Map();
    const group = metricGroups.get(start);
    if (!group) {
      metricGroups.set(start, {
        samples: 1, min: sample.value, max: sample.value, mean: sample.value,
      });
    } else {
      const count = group.samples + 1;
      group.mean = interpolateFinite(group.mean, sample.value, 1 / count);
      group.samples = count;
      group.min = Math.min(group.min, sample.value);
      group.max = Math.max(group.max, sample.value);
    }
    groups.set(metricId, metricGroups);
  }

  const result: BoundedMetricWindow[] = [];
  for (const [metricId, metricGroups] of groups) {
    for (const [start, summary] of metricGroups) {
      const nextUtcDay = (Math.floor(start / UTC_DAY_MS) + 1) * UTC_DAY_MS;
      result.push({
        metricId,
        start: new Date(start).toISOString(),
        endExclusive: new Date(Math.min(start + width, nextUtcDay)).toISOString(),
        windowMinutes,
        ...summary,
      });
    }
  }
  return result.sort((a, b) =>
    compareMetricIdentifiers(a.metricId, b.metricId) || a.start.localeCompare(b.start));
}

export interface DailyMetricSummary {
  metricId: string;
  date: string;
  count: number;
  minimum: number;
  maximum: number;
  average: number;
}

/** UTC daily summaries in chronological order, then by metric. */
export function summarizeDailyMetrics(samples: readonly MetricSample[]): DailyMetricSummary[] {
  return bucketMetricSamples(samples, 1440).map(window => ({
    metricId: window.metricId,
    date: window.start.slice(0, 10),
    count: window.samples,
    minimum: window.min,
    maximum: window.max,
    average: window.mean,
  })).sort((a, b) => a.date.localeCompare(b.date) ||
    compareMetricIdentifiers(a.metricId, b.metricId));
}
