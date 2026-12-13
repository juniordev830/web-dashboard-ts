export { summarizeMetricDistributions } from './statistics';
export { bucketMetricSamples, summarizeDailyMetrics } from './windowed';
export type { BoundedMetricWindow, DailyMetricSummary, MetricWindow } from './windowed';
export type { MetricDistribution, MetricObservation } from './statistics';

import { evaluateMetricAlerts } from './alerts';
import { metricIdentifier } from './metric-id';
import { bucketMetricSamples, summarizeDailyMetrics } from './windowed';

export interface DashboardMetric {
  id: string;
  title: string;
  value: number;
  unit: string;
  status: 'optimal' | 'warning' | 'critical';
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: 'admin' | 'editor' | 'viewer';
}

export function formatMetric(metric: DashboardMetric): string {
  return `[${metric.status.toUpperCase()}] ${metric.title}: ${metric.value.toLocaleString()} ${metric.unit}`;
}

type ObservedHealthStatus = 'HEALTHY' | 'WARNING' | 'CRITICAL';

export type DashboardHealth =
  | { status: 'NO_DATA'; score: null; totalMetrics: 0 }
  | { status: ObservedHealthStatus; score: number; totalMetrics: number };

export function calculateSummary(metrics: DashboardMetric[]): {
  totalMetrics: number;
  totalsByUnit: Record<string, number>;
  healthStatus: ObservedHealthStatus;
} {
  if (!Array.isArray(metrics)) {
    throw new TypeError('Metrics must be an array');
  }
  // Map avoids collisions with inherited Object keys such as toString and __proto__.
  const totalsByUnit = new Map<string, number>();

  for (const metric of metrics) {
    metricIdentifier(metric?.id);
    if (typeof metric.value !== 'number' || !Number.isFinite(metric.value)) {
      throw new RangeError(`Metric "${metric.id}" must have a finite numeric value`);
    }
    if (typeof metric.unit !== 'string') {
      throw new RangeError(`Metric "${metric.id}" must have a non-empty unit`);
    }
    const unit = metric.unit.trim();
    if (!unit) {
      throw new RangeError(`Metric "${metric.id}" must have a non-empty unit`);
    }
    const total = (totalsByUnit.get(unit) ?? 0) + metric.value;
    if (!Number.isFinite(total)) {
      throw new RangeError(`Aggregated total for unit "${unit}" must remain finite`);
    }
    totalsByUnit.set(unit, total);
  }

  const validStatuses = new Set<DashboardMetric['status']>(['optimal', 'warning', 'critical']);
  for (const metric of metrics) {
    if (!validStatuses.has(metric.status)) {
      throw new RangeError(`Metric \"${metric.id}\" has an unsupported status`);
    }
  }

  const warningCount = metrics.filter(m => m.status === 'warning').length;
  const criticalCount = metrics.filter(m => m.status === 'critical').length;

  return {
    totalMetrics: metrics.length,
    totalsByUnit: Object.fromEntries(totalsByUnit),
    healthStatus: criticalCount > 0 ? 'CRITICAL' : warningCount > 0 ? 'WARNING' : 'HEALTHY'
  };
}

export function calculateHealthScore(metrics: DashboardMetric[]): number {
  // Validate the same runtime constraints as the summary before scoring.
  calculateSummary(metrics);
  return scoreValidatedMetrics(metrics);
}

/** Distinguish absence of observations from a healthy observed dashboard. */
export function describeDashboardHealth(metrics: DashboardMetric[]): DashboardHealth {
  const summary = calculateSummary(metrics);
  if (summary.totalMetrics === 0) return { status: 'NO_DATA', score: null, totalMetrics: 0 };
  return {
    status: summary.healthStatus,
    score: scoreValidatedMetrics(metrics),
    totalMetrics: summary.totalMetrics,
  };
}

function scoreValidatedMetrics(metrics: DashboardMetric[]): number {
  if (metrics.length === 0) return 100;

  const warningCount = metrics.filter(metric => metric.status === 'warning').length;
  const criticalCount = metrics.filter(metric => metric.status === 'critical').length;
  const penalty = warningCount * 15 + criticalCount * 50;
  return Math.max(0, Math.round(100 - (penalty / metrics.length)));
}

export function main(): void {
  const metrics: DashboardMetric[] = [
    { id: '1', title: 'Active Users', value: 1250, unit: 'users', status: 'optimal' },
    { id: '2', title: 'Revenue', value: 45200, unit: 'USD', status: 'optimal' },
    { id: '3', title: 'API Latency', value: 340, unit: 'ms', status: 'warning' }
  ];

  console.log('=== Web Dashboard Metrics ===');
  metrics.forEach(m => console.log(formatMetric(m)));
  console.log('Summary:', calculateSummary(metrics));
  const alerts = evaluateMetricAlerts(metrics, [
    { metricId: '3', direction: 'above', warning: 300, critical: 500 },
    { metricId: '1', direction: 'below', warning: 100, critical: 20 },
  ]);
  console.log('Threshold alerts:', alerts);

}

async function printMetricsJson(windowMinutes?: number): Promise<void> {
  const limit = 8 * 1024 * 1024;
  const chunks: Buffer[] = [];
  let bytes = 0;
  try {
    for await (const chunk of process.stdin as AsyncIterable<Buffer>) {
      bytes += chunk.length;
      if (bytes > limit) throw new RangeError('A entrada excede 8 MiB.');
      chunks.push(chunk);
    }
  } catch (error) {
    if (error instanceof RangeError) throw error;
    throw new Error('Não foi possível ler a entrada padrão.');
  }

  let input: string;
  try {
    input = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks, bytes));
  } catch {
    throw new Error('A entrada deve usar UTF-8 válido.');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(input);
  } catch {
    throw new Error('A entrada deve conter JSON válido.');
  }
  if (!Array.isArray(parsed)) throw new Error('A entrada deve ser um array JSON de amostras.');

  let summary;
  try {
    summary = windowMinutes === undefined
      ? summarizeDailyMetrics(parsed)
      : bucketMetricSamples(parsed, windowMinutes);
  } catch {
    throw new Error('Entrada rejeitada: amostra inválida, horário duplicado na mesma métrica ou mais de 100000 amostras.');
  }
  console.log(JSON.stringify(summary));
}

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.length === 0) {
    main();
  } else if ((args.length === 1 && args[0] === '--daily-json') ||
      (args.length === 2 && args[0] === '--window-json' &&
      /^[1-9][0-9]{0,3}$/.test(args[1]) && Number(args[1]) <= 1440)) {
    const windowMinutes = args[0] === '--window-json' ? Number(args[1]) : undefined;
    void printMetricsJson(windowMinutes).catch((error: Error) => {
      console.error(error.message);
      process.exitCode = 2;
    });
  } else {
    console.error('Uso: node dist/index.js [--daily-json | --window-json MINUTOS] < amostras.json');
    process.exitCode = 2;
  }
}
