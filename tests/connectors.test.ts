import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig, validateConfig } from '../gateway/config.js';
import { Engine } from '../gateway/engine.js';
import { openStore, issueCredential } from '../gateway/store.js';
import { randomUUID } from 'node:crypto';

test('GitHub and Stripe dispatch only approved operations with fixed destinations', async t => {
  const db = openStore(':memory:');
  t.after(() => db.close());
  const config = loadConfig('config/templates/github.json');
  config.tools.push(...loadConfig('config/templates/stripe.json').tools);
  const [github, stripe] = config.tools;
  for (const tool of config.tools) {
    issueCredential(db, tool.agents[0], 'agent');
    assert.throws(() => validateConfig({ ...config, tools: [{...tool, approval: false}] }));
    assert.throws(() => validateConfig({ ...config, tools: [{...tool, url: 'https://example.org'}] }));
  }
  const engine = new Engine(db, config, 'test-key');
  const sent: Request[] = [];
  let headChanged = false;
  t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    sent.push(new Request(url, options));
    if (url === stripe.url) return Response.json({ status: 'succeeded', id: 're_mock' });
    return headChanged ? new Response(null, {status:409}) : Response.json({merged:true, sha:'approved'});
  });
  process.env.WZ_GITHUB_TOKEN = 'fixture-token';
  process.env.WZ_STRIPE_TEST_KEY = 'sk_test_fixture';
  const merge = (sha: string) => engine.submit('release-agent', {tool:github.name,arguments:{sha}}, randomUUID());
  const sha = 'c'.repeat(40);
  assert.equal((await merge('bad')).reason, 'INVALID_ARGUMENTS');
  const request = await merge(sha);
  assert.equal(request.state, 'pending');
  assert.equal(sent.length, 0);
  assert.equal((await engine.resolve(request.id, true)).state, 'succeeded');
  assert.equal(sent[0].url, github.url);
  assert.equal(sent[0].method, 'PUT');
  assert.equal(sent[0].headers.get('authorization'), 'Bearer fixture-token');
  assert.deepEqual(await sent[0].json(), {sha, merge_method:'squash'});
  headChanged = true;
  assert.equal((await engine.resolve((await merge(sha)).id, true)).reason, 'GITHUB_HEAD_CHANGED');
  const refund = () => engine.submit('finance-agent', {tool:stripe.name,arguments:{amount:450000,payment_intent:'pi_mock'}},randomUUID());
  assert.equal((await engine.resolve((await refund()).id, true)).state, 'succeeded');
  assert.equal(sent[2].url, stripe.url);
  assert.equal(await sent[2].text(), 'payment_intent=pi_mock&amount=450000');
  process.env.WZ_STRIPE_TEST_KEY = 'sk_live_fixture';
  assert.equal((await engine.resolve((await refund()).id, true)).reason, 'TEST_CREDENTIAL_REQUIRED');
  assert.equal(sent.length, 3);
});
