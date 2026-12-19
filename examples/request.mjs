import { WorkerZero } from '../sdk/js/dist/js/index.js';

const [scenario, value, amount] = process.argv.slice(2);
const token = process.env.WZ_AGENT_TOKEN;
if (!token || !value || !['github','stripe'].includes(scenario)) {
  throw Error('Set WZ_AGENT_TOKEN, then pass github <head-sha> or stripe <test-payment-intent> <minor-units>.');
}
const client = new WorkerZero(process.env.WZ_URL || 'http://127.0.0.1:3000', token);
const execution = scenario === 'github'
  ? await client.execute('merge_pull_request', { sha: value })
  : await client.execute('refund_payment', { payment_intent: value, amount: Number(amount) });
console.log(execution.id, execution.state, execution.reason);
const result = execution.state === 'pending' ? await client.wait(execution.id) : execution;
console.log(result.state, result.reason, result.result);
if (result.state !== 'succeeded') process.exitCode = 1;
