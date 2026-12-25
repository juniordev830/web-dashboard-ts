import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { test } from 'node:test';

const limit = 8 * 1024 * 1024;
const script = join(__dirname, 'index.js');

function cli(input: string | Buffer, ...args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { input, encoding: 'utf8', timeout: 10_000 });
}

test('summarizes real stdin samples in UTC with only JSON on stdout', () => {
  const samples = [
    { metricId: 'latência', timestamp: '2026-11-02T00:00:00.000Z', value: 30 },
    { metricId: 'latência', timestamp: '2026-11-01T23:59:59.999Z', value: 10 },
    { metricId: 'latência', timestamp: '2026-11-01T22:59:59.999Z', value: 20 },
  ];
  const result = cli(JSON.stringify(samples), '--daily-json');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');
  assert.deepEqual(JSON.parse(result.stdout), [
    { metricId: 'latência', date: '2026-11-01', count: 2, minimum: 10, maximum: 20, average: 15 },
    { metricId: 'latência', date: '2026-11-02', count: 1, minimum: 30, maximum: 30, average: 30 },
  ]);
  assert.match(cli('').stdout, /Web Dashboard Metrics/);
});

test('accepts the exact byte cap and rejects larger or invalid input without partial output', () => {
  const exact = Buffer.alloc(limit, 0x20);
  exact.write('[]');
  const result = cli(exact, '--daily-json');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.trim(), '[]');

  for (const [input, message] of [
    [Buffer.concat([exact, Buffer.from(' ')]), /8 MiB/],
    [Buffer.from([0xc3, 0x28]), /UTF-8/],
    ['not JSON', /JSON/],
    ['{"samples":[]}', /array/],
    ['[{"metricId":"latency","value":5,"timestamp":"2026-11-02"}]', /amostra inválida/],
  ] as const) {
    const rejected = cli(input, '--daily-json');
    assert.equal(rejected.status, 2, rejected.stderr);
    assert.equal(rejected.stdout, '');
    assert.match(rejected.stderr, message);
  }
});

test('exports explicit UTC windows, including the last short window of a day', () => {
  const input = JSON.stringify([
    { metricId: 'latency', timestamp: '2026-11-02T00:00:00.000Z', value: 30 },
    { metricId: 'latency', timestamp: '2026-11-01T23:59:59.999Z', value: 10 },
    { metricId: 'latency', timestamp: '2026-11-01T23:55:00.000Z', value: 20 },
  ]);
  const result = cli(input, '--window-json', '7');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');
  assert.deepEqual(JSON.parse(result.stdout), [
    { metricId: 'latency', start: '2026-11-01T23:55:00.000Z',
      endExclusive: '2026-11-02T00:00:00.000Z', windowMinutes: 7, samples: 2, min: 10, max: 20, mean: 15 },
    { metricId: 'latency', start: '2026-11-02T00:00:00.000Z',
      endExclusive: '2026-11-02T00:07:00.000Z', windowMinutes: 7, samples: 1, min: 30, max: 30, mean: 30 },
  ]);
  assert.equal(cli('[]', '--window-json', '1440').stdout.trim(), '[]');
});

test('rejects invalid window arguments and samples without stdout', () => {
  for (const args of [['--window-json'], ['--window-json', '0'], ['--window-json', '1441'],
    ['--window-json', '1e1'], ['--window-json', '1.5'], ['--window-json', '7', 'extra']]) {
    const result = cli('[]', ...args);
    assert.equal(result.status, 2, result.stderr);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /--window-json/);
  }
  const sample = { metricId: 'latency', timestamp: '2026-11-02T00:00:00.000Z', value: 30 };
  const result = cli(JSON.stringify([sample, sample]), '--window-json', '1');
  assert.equal(result.status, 2, result.stderr);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /duplicado/);
});

test('rejects escaped malformed Unicode identifiers with no sensitive detail in diagnostics', () => {
  for (const flag of [['--daily-json'], ['--window-json', '15']]) {
    const result = cli(JSON.stringify([{metricId: 'PRIVATE-KEY\ud800', timestamp: '2026-11-02T10:00:00.000Z', value: 1}]), ...flag);
    assert.equal(result.status, 2);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /amostra inválida/);
    assert.doesNotMatch(result.stderr, /PRIVATE-KEY/);
  }
});
