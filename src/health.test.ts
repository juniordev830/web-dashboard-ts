import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calculateHealthScore, calculateSummary, describeDashboardHealth } from './index';
import type { DashboardMetric } from './index';

const observedZero: DashboardMetric = {
  id: 'fictional-latency', title: 'Amostra fictícia', value: 0, unit: 'ms', status: 'optimal',
};

test('dashboard health distinguishes no observations from an observed zero', () => {
  assert.deepEqual(describeDashboardHealth([]), { status: 'NO_DATA', score: null, totalMetrics: 0 });
  assert.deepEqual(describeDashboardHealth([observedZero]), {
    status: 'HEALTHY', score: 100, totalMetrics: 1,
  });
  assert.equal(calculateHealthScore([]), 100);
  assert.equal(calculateSummary([]).healthStatus, 'HEALTHY');
});

test('dashboard health uses the established status priority and score', () => {
  const warning: DashboardMetric = { ...observedZero, id: 'fictional-warning', status: 'warning' };
  const critical: DashboardMetric = { ...observedZero, id: 'fictional-critical', status: 'critical' };
  const metrics = [Object.freeze(warning), Object.freeze(critical), Object.freeze(observedZero)];
  const before = JSON.stringify(metrics);
  assert.deepEqual(describeDashboardHealth(metrics), { status: 'CRITICAL', score: 78, totalMetrics: 3 });
  assert.deepEqual(describeDashboardHealth([warning]), { status: 'WARNING', score: 85, totalMetrics: 1 });
  assert.equal(JSON.stringify(metrics), before);
});

test('dashboard health does not treat invalid input as absent observations', () => {
  assert.throws(() => describeDashboardHealth(null as unknown as DashboardMetric[]), TypeError);
  assert.throws(() => describeDashboardHealth([{ ...observedZero, value: Infinity }]), RangeError);
  const invalid = { ...observedZero, status: 'unexpected' } as unknown as DashboardMetric;
  assert.throws(() => describeDashboardHealth([invalid]), RangeError);
});
