const assert = require('node:assert/strict');
const { performance } = require('node:perf_hooks');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const size = 1000;
const samples = Array.from({length: size}, (_, i) => ({metricId:'synthetic', timestamp:new Date(Date.UTC(2026,0,1)+i*60000).toISOString(),value: i}));
const input = JSON.stringify(samples);
const times = [];
for (let i=0;i<5;i++) {
  const start = performance.now();
  const result=spawnSync(process.execPath,[path.join(__dirname,'../dist/index.js'),'--daily-json'],{input,encoding:'utf8',timeout:10000});
  assert.equal(result.status,0,result.stderr);
  assert.equal(JSON.parse(result.stdout)[0].count,size);
  times.push(performance.now()-start);
}
console.log('CLI 1000 samples median 5 runs (ms):',times.sort((a,b)=>a-b)[2].toFixed(2));
