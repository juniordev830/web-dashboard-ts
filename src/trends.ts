/**
 * Pure UTC time-series analysis for monitoring dashboards.
 * Input samples are never mutated and no network or storage is used.
 */
export interface MetricSample {
  metricId: string;
  timestamp: string; // canonical UTC, e.g. 2026-11-02T10:00:00.000Z
  value: number;
}

export interface MetricTrend {
  metricId: string;
  sampleCount: number;
  firstTimestamp: string;
  lastTimestamp: string;
  firstValue: number;
  lastValue: number;
  absoluteChange: number;
  percentageChange: number | null;
  direction: 'up' | 'down' | 'flat';
}

type TimedSample = { timestamp: string; epoch: number; value: number };
type TrendGroup = { first: TimedSample; last: TimedSample; seen: Set<number> };
const UTC_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

export function parseTimestamp(timestamp: string): number {
  if (typeof timestamp !== 'string' || !UTC_TIMESTAMP.test(timestamp)) {
    throw new RangeError('Sample timestamp must use canonical UTC ISO 8601 format');
  }
  const epoch = Date.parse(timestamp);
  // Date.parse may roll invalid calendar days forward; require a round-trip.
  if (!Number.isFinite(epoch) || new Date(epoch).toISOString() !== timestamp) {
    throw new RangeError('Invalid sample timestamp');
  }
  return epoch;
}

/**
 * Compares the earliest and latest observations for each metric with >= 2 samples.
 * A zero baseline yields percentageChange: null, never Infinity/NaN.
 * Percentage change uses the absolute value of the first observation as its base.
 */
export function calculateMetricTrends(samples: readonly MetricSample[]): MetricTrend[] {
  if (!Array.isArray(samples)) {
    throw new TypeError('Samples must be an array');
  }
  if (samples.length > 100_000) {
    throw new RangeError('At most 100000 samples');
  }

  const groups = new Map<string, TrendGroup>();

  for (const sample of samples) {
    if (!sample || typeof sample.metricId !== 'string' || !sample.metricId.trim()) {
      throw new RangeError('Sample metricId must be a non-empty string');
    }
    if (!Number.isFinite(sample.value)) {
      throw new RangeError(`Sample value for metric "${sample.metricId}" must be finite`);
    }

    const id = sample.metricId.trim();
    const epoch = parseTimestamp(sample.timestamp);
    const group = groups.get(id);
    const point = { timestamp: sample.timestamp, epoch, value: sample.value };
    if (!group) {
      groups.set(id, { first: point, last: point, seen: new Set([epoch]) });
      continue;
    }
    if (group.seen.has(epoch)) {
      throw new RangeError(`Duplicate sample timestamp for metric "${id}"`);
    }
    group.seen.add(epoch);
    if (epoch < group.first.epoch) group.first = point;
    if (epoch > group.last.epoch) group.last = point;
  }

  const output: MetricTrend[] = [];
  for (const [metricId, { first, last, seen }] of groups) {
    if (seen.size < 2) continue;
    const absoluteChange = last.value - first.value;
    if (!Number.isFinite(absoluteChange)) {
      throw new RangeError(`Trend change for metric "${metricId}" is not finite`);
    }
    const percentageChange =
      first.value === 0 ? null : (absoluteChange / Math.abs(first.value)) * 100;
    if (percentageChange !== null && !Number.isFinite(percentageChange)) {
      throw new RangeError(`Trend percentage for metric "${metricId}" is not finite`);
    }

    output.push({
      metricId,
      sampleCount: seen.size,
      firstTimestamp: first.timestamp,
      lastTimestamp: last.timestamp,
      firstValue: first.value,
      lastValue: last.value,
      absoluteChange,
      percentageChange,
      direction: absoluteChange > 0 ? 'up' : absoluteChange < 0 ? 'down' : 'flat',
    });
  }
  return output.sort((a, b) => a.metricId.localeCompare(b.metricId));
}
