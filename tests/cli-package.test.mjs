import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';

test('compiled CLI starts an isolated demo and waits for an admin before looping', { timeout: 45000 }, async () => {
  const cli = process.env.WZ_CLI_PATH || 'dist/cli.js';
  const child = spawn(process.execPath, [cli, 'demo', '--no-open'], { stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  child.stdout.on('data', chunk => { output += chunk.toString(); });
  const waitFor = async expression => {
    for (let attempt = 0; attempt < 200; attempt++) {
      const match = output.match(expression);
      if (match) return match;
      if (child.exitCode !== null) throw Error('CLI exited unexpectedly');
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw Error('CLI did not reach expected stage');
  };
  try {
    const [, url] = await waitFor(/Dashboard: (http:\/\/127\.0\.0\.1:\d+)/);
    const [, token] = await waitFor(/Temporary administrator token: (wz_[a-f0-9]+)/);
    const [, id] = await waitFor(/Execution ID: ([a-f0-9-]+)/);
    assert.equal((await fetch(url)).status, 200);
    const headers = { Authorization: 'Bearer ' + token };
    const pending = await fetch(url + '/v1/executions/' + id, { headers }).then(r => r.json());
    assert.equal(pending.state, 'pending');
    assert.equal(pending.arguments.customerEmail, '[REDACTED]');
    assert.equal((await fetch(url + '/v1/admin/approvals/' + id + '/approve', { method: 'POST', headers })).status, 200);
    await waitFor(/Repeated call: blocked RATE_LIMIT_EXCEEDED/);
    const history = await fetch(url + '/v1/admin/executions', { headers }).then(r => r.json());
    assert(history.items.some(e => e.tool === 'delete_database' && e.state === 'blocked'));
    assert(history.items.some(e => e.tool === 'issue_refund' && e.state === 'succeeded'));
    assert(history.items.some(e => e.tool === 'send_mass_email' && e.state === 'blocked'));
    assert.equal((await fetch(url + '/demo/reset', { method: 'POST' })).status, 403);
    assert.equal((await fetch(url + '/demo/reset', { method: 'POST', headers })).status, 200);
    await waitFor(/Execution ID: [a-f0-9-]+[\s\S]*Execution ID: [a-f0-9-]+/);
    const reset = await fetch(url + '/v1/admin/executions', { headers }).then(r => r.json());
    assert(reset.items.some(e => e.tool === 'issue_refund' && e.state === 'pending' && e.id !== id));
    assert(!reset.items.some(e => e.id === id));
  } finally {
    if (child.exitCode === null) {
      child.kill();
      await once(child, 'exit');
    }
  }
});
