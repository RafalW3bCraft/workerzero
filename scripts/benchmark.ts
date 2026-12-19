import { performance } from 'node:perf_hooks';
import { startInteractiveDemo } from '../demo/interactive.js';
import { WorkerZero } from '../sdk/typescript.js';

const samples = 100;
const demo = await startInteractiveDemo(samples + 10);
try {
  const client = new WorkerZero(demo.url, demo.agentToken);
  const times: number[] = [];
  for (let index = 0; index < samples + 10; index++) {
    const start = performance.now();
    const result = await client.execute('read_ticket', { ticketId: 'T-101' });
    if (result.state !== 'succeeded') throw Error('Unexpected execution state: ' + result.state);
    if (index >= 10) times.push(performance.now() - start);
  }
  times.sort((a, b) => a - b);
  const percentile = (p: number) => Number(times[Math.ceil(times.length * p) - 1].toFixed(2));
  console.log(JSON.stringify({ node: process.version, platform: process.platform, arch: process.arch, samples,
    scenario: 'sequential HTTP gateway calls to local mock upstream, in-memory SQLite, 10 warmups',
    p50Ms: percentile(.5), p95Ms: percentile(.95), p99Ms: percentile(.99) }, null, 2));
} finally {
  await demo.stop();
}
