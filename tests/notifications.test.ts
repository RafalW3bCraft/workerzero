import { test } from 'node:test';
import assert from 'node:assert/strict';
import { approvalNotifier } from '../gateway/notifications.js';

test('approval notifications use fixed HTTPS Slack or Discord destinations and minimal metadata', async () => {
  const sent: RequestInit[] = [];
  const send = async (_url: unknown, options: RequestInit) => {
    sent.push(options);
    return new Response(null, { status: 204 });
  };
  assert.throws(() => approvalNotifier('http://hooks.slack.com/services/x'));
  assert.throws(() => approvalNotifier('https://hooks.slack.com.evil.test/services/x'));
  const notice = { id: 'execution-1', tool: 'refund', agent: 'support' };
  await approvalNotifier('https://hooks.slack.com/services/test', send)(notice);
  await approvalNotifier('https://discord.com/api/webhooks/test', send)(notice);
  assert.equal(sent[0].redirect, 'error');
  assert.match(JSON.parse(String(sent[0].body)).text, /execution-1/);
  assert.deepEqual(JSON.parse(String(sent[1].body)).allowed_mentions, { parse: [] });
});
