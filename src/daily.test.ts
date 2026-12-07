import assert from 'node:assert/strict';
import { test } from 'node:test';
import { summarizeDailyMetrics } from './index';
import type { MetricSample } from './trends';

test('daily summary is a date-first chart series independent of input order', () => {
  const input: readonly MetricSample[] = Object.freeze([
    Object.freeze({ metricId: 'latency', timestamp: '2026-12-02T00:00:00.000Z', value: 20 }),
    Object.freeze({ metricId: 'users', timestamp: '2026-12-01T23:59:59.999Z', value: 5 }),
    Object.freeze({ metricId: 'latency', timestamp: '2026-12-01T23:59:59.999Z', value: 10 }),
    Object.freeze({ metricId: ' latency ', timestamp: '2026-12-01T12:00:00.000Z', value: 4 }),
  ]);
  const expected = [
    { metricId: 'latency', date: '2026-12-01', count: 2, minimum: 4, maximum: 10, average: 7 },
    { metricId: 'users', date: '2026-12-01', count: 1, minimum: 5, maximum: 5, average: 5 },
    { metricId: 'latency', date: '2026-12-02', count: 1, minimum: 20, maximum: 20, average: 20 },
  ];
  assert.deepEqual(summarizeDailyMetrics(input), expected);
  assert.deepEqual(summarizeDailyMetrics([...input].reverse()), expected);
});

test('daily summary inherits window validation and finite arithmetic', () => {
  const sample = { metricId: '__proto__', timestamp: '2026-12-01T00:00:00.000Z', value: Number.MAX_VALUE };
  assert.deepEqual(summarizeDailyMetrics([]), []);
  const [day] = summarizeDailyMetrics([sample, { ...sample, timestamp: '2026-12-01T00:01:00.000Z' }]);
  assert.equal(day.average, Number.MAX_VALUE);
  assert.throws(() => summarizeDailyMetrics([sample, { ...sample, metricId: ' __proto__ ' }]), /Duplicate/);
  assert.throws(() => summarizeDailyMetrics([{ ...sample, timestamp: '2026-02-30T00:00:00.000Z' }]), RangeError);
});
