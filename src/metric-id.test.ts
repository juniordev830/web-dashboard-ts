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

test('distinct IDs that collate equally have stable output order', () => {
  const precomposed = 'café';
  const decomposed = 'cafe\u0301';
  const expected = [decomposed, precomposed];
  for (const order of [[precomposed, decomposed], [decomposed, precomposed]]) {
    const metrics = order.map(metric);
    const rules = order.map(metricId => ({
      metricId, direction: 'above' as const, warning: 5, critical: 10,
    }));
    const samples = order.flatMap(id => [sample(id, '00'), sample(id, '01')]);
    const reports = [
      evaluateMetricAlerts(metrics, rules).alerts,
      summarizeMetricDistributions(samples),
      calculateMetricTrends(samples),
      bucketMetricSamples(samples),
    ];
    for (const rows of reports) {
      assert.deepEqual(rows.map(row => row.metricId), expected);
    }
  }
});

test('rejects isolated UTF-16 surrogates and display controls without rejecting paired Unicode', () => {
  for (const id of ['a\ud800', 'a\udfff', 'a\u0085', 'a\u061c', 'a\u200e', 'a\u200f']) {
    assert.throws(() => summarizeMetricDistributions([sample(id, '00')]), RangeError);
    assert.throws(() => bucketMetricSamples([sample(id, '00')]), RangeError);
    assert.throws(() => calculateMetricTrends([sample(id, '00')]), RangeError);
    assert.throws(() => calculateSummary([metric(id)]), RangeError);
    assert.throws(() => evaluateMetricAlerts([metric(id)], []), RangeError);
  }
  assert.equal(bucketMetricSamples([sample('métrica🚲', '00')])[0].metricId, 'métrica🚲');
});
