import type { Tool } from './config.js';

export function validateConnector(tool: Tool) {
  if (!tool.connector) return;
  if (!tool.approval || !tool.credentialEnv || tool.redact.length) {
    throw Error('Connectors require an approval, a gateway credential and visible review fields');
  }
  if (tool.connector === 'github-merge') {
    if (!/^https:\/\/api\.github\.com\/repos\/[\w-]+\/[\w.-]+\/pulls\/[1-9]\d*\/merge$/.test(tool.url) ||
        new URL(tool.url).href !== tool.url || tool.method !== 'PUT' ||
        Object.keys(tool.fields).join() !== 'sha' || tool.fields.sha.type !== 'string' || !tool.fields.sha.required) {
      throw Error('GitHub merge requires a fixed repository and pull request plus the reviewed head SHA');
    }
  } else if (tool.connector === 'stripe-test-refund') {
    if (tool.url !== 'https://api.stripe.com/v1/refunds' || tool.method !== 'POST' ||
        Object.keys(tool.fields).sort().join() !== 'amount,payment_intent' ||
        tool.fields.amount.type !== 'number' || tool.fields.payment_intent.type !== 'string' ||
        !tool.fields.amount.required || !tool.fields.payment_intent.required) throw Error('Invalid Stripe refund configuration');
  } else throw Error('Unknown connector');
}

export function validConnectorArgs(tool: Tool, args: Record<string, unknown>) {
  if (tool.connector === 'github-merge') return typeof args.sha === 'string' && /^[a-f0-9]{40}$/i.test(args.sha);
  if (tool.connector === 'stripe-test-refund') {
    return typeof args.payment_intent === 'string' && /^pi_[a-zA-Z0-9]+$/.test(args.payment_intent)
      && typeof args.amount === 'number' && Number.isSafeInteger(args.amount) && args.amount > 0;
  }
  return true;
}

export function requestBody(tool: Tool, args: unknown, headers: Record<string, string>) {
  if (tool.connector === 'github-merge') {
    headers.Accept = 'application/vnd.github+json';
    headers['User-Agent'] = 'WorkerZero';
    return JSON.stringify({ sha: (args as { sha: string }).sha, merge_method: 'squash' });
  }
  if (tool.connector === 'stripe-test-refund') {
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
    const { amount, payment_intent } = args as { amount: number; payment_intent: string };
    return new URLSearchParams({ payment_intent, amount: String(amount) }).toString();
  }
  return JSON.stringify(args);
}
