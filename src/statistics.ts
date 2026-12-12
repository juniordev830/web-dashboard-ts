import { compareMetricIdentifiers, metricIdentifier } from './metric-id';

/**
 * Dependency-free descriptive statistics for dashboard metrics.
 *
 * Observations can come from any source; this function does not fetch,
 * persist or mutate the caller's data.
 */
export interface MetricObservation {
  metricId: string;
  value: number;
}

export interface MetricDistribution {
  metricId: string;
  sampleCount: number;
  min: number;
  max: number;
  mean: number;
  median: number;
  p95: number;
}

export function interpolateFinite(from: number, to: number, fraction: number): number {
  // Opposite signs can be added safely. For equal weights this also keeps
  // a small residual that would disappear when rounding their difference.
  if (fraction === 0.5 && ((from < 0 && to > 0) || (from > 0 && to < 0))) {
    return (from + to) / 2;
  }
  const delta = to - from;
  // Apply the offset when it fits, and only split the weights when the difference overflows.
  return Number.isFinite(delta)
    ? from + delta * fraction
    : from * (1 - fraction) + to * fraction;
}

/**
 * Interpolated quantile using the (n - 1) * percentile index.
 * Weighted interpolation avoids intermediate overflow for extreme values.
 */
function quantile(sorted: readonly number[], percentile: number): number {
  const position = (sorted.length - 1) * percentile;
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  const fraction = position - lower;
  return interpolateFinite(sorted[lower], sorted[upper], fraction);
}

/** Groups observations by trimmed metricId, with stable finite statistics. */
export function summarizeMetricDistributions(
  observations: readonly MetricObservation[]
): MetricDistribution[] {
  if (!Array.isArray(observations)) {
    throw new TypeError('Observations must be an array');
  }
  if (observations.length > 100_000) {
    throw new RangeError('At most 100000 observations are supported');
  }

  const groups = new Map<string, number[]>();
  for (const observation of observations) {
    const id = metricIdentifier(observation?.metricId, 'Observation metricId');
    if (typeof observation.value !== 'number' || !Number.isFinite(observation.value)) {
      throw new RangeError('Observation value must be a finite number');
    }
    const values = groups.get(id) ?? [];
    values.push(observation.value);
    groups.set(id, values);
  }

  const distributions: MetricDistribution[] = [];
  for (const [metricId, values] of groups) {
    const sorted = [...values].sort((a, b) => a < b ? -1 : a > b ? 1 : 0);

    // Online mean avoids overflowing an intermediate sum.
    let mean = 0;
    for (let index = 0; index < values.length; index += 1) {
      const count = index + 1;
      mean = interpolateFinite(mean, values[index], 1 / count);
    }

    distributions.push({
      metricId,
      sampleCount: values.length,
      min: sorted[0],
      max: sorted[sorted.length - 1],
      mean,
      median: quantile(sorted, 0.5),
      p95: quantile(sorted, 0.95)
    });
  }

  return distributions.sort((a, b) => compareMetricIdentifiers(a.metricId, b.metricId));
}
