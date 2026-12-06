import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calculateSummary } from './index';
import { evaluateMetricAlerts } from './alerts';
import { summarizeMetricDistributions } from './statistics';
import { calculateMetricTrends } from './trends';
import { bucketMetricSamples } from './windowed';

const metric = (id: string) => ({ id, title: 'Demo', value: 1, unit: 'ms', status: 'optimal' as const });
const sample = (metricId: string, minute: string) => ({
  metricId, timestamp: `2026-12-06T18:${minute}:00.000Z`, value: 1,
});

test('all aggregations accept the same maximum identifier length', () => {
  const maxLength = 'a'.repeat(120);
  const calls = [
    (id: string) => calculateSummary([metric(id)]),
    (id: string) => evaluateMetricAlerts([metric(id)], []),
    (id: string) => summarizeMetricDistributions([sample(id, '00')]),
    (id: string) => calculateMetricTrends([sample(id, '00'), sample(id, '01')]),
    (id: string) => bucketMetricSamples([sample(id, '00')]),
  ];
  for (const aggregate of calls) {
    assert.doesNotThrow(() => aggregate(maxLength));
    assert.throws(() => aggregate(maxLength + 'b'), RangeError);
  }
});

test('all grouping functions preserve accented identifiers and trim outer spaces', () => {
  const samples = [sample(' métricas ', '00'), sample('métricas', '01')];
  assert.deepEqual(summarizeMetricDistributions(samples).map(item => item.metricId), ['métricas']);
  assert.deepEqual(calculateMetricTrends(samples).map(item => item.metricId), ['métricas']);
  assert.deepEqual(bucketMetricSamples(samples).map(item => item.metricId), ['métricas']);
});
