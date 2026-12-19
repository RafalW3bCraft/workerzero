import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { once } from 'node:events';
import type { Server } from 'node:http';
import { createApp } from '../gateway/app.js';
import { loadConfig, validateConfig } from '../gateway/config.js';
import { serveConsole } from '../gateway/console.js';
import { issueCredential, openStore } from '../gateway/store.js';
import { demoUpstream } from './upstream.js';
import { WorkerZero } from '../sdk/typescript.js';

const root = fileURLToPath(new URL('../', import.meta.url));
async function listen(server: Server) {
  if (!server.listening) await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw Error('Could not start demo.');
  return 'http://127.0.0.1:' + address.port;
}

export async function startInteractiveDemo(readLimit = 5) {
  const token = randomBytes(32).toString('hex');
  process.env.WZ_INTERACTIVE_UPSTREAM_TOKEN = token;
  const upstream = demoUpstream(token).listen(0, '127.0.0.1');
  const upstreamUrl = await listen(upstream);
  const config = loadConfig(resolve(root, 'config/tools.json'));
  config.tools[0].callsPerMinute = readLimit;
  for (const tool of config.tools) {
    tool.url = upstreamUrl + new URL(tool.url).pathname;
    tool.credentialEnv = 'WZ_INTERACTIVE_UPSTREAM_TOKEN';
  }
  config.tools.push(
    { ...config.tools[1], name: 'delete_database', url: upstreamUrl + '/database/delete', denied: true },
    { ...config.tools[1], name: 'send_mass_email', url: upstreamUrl + '/gmail/send', denied: true,
      fields: { recipients: { type: 'number', required: true } } },
    { ...config.tools[2], name: 'issue_refund', url: upstreamUrl + '/refunds', approval: true,
      fields: { amount: { type: 'number', required: true }, customerEmail: { type: 'string', required: true } },
      redact: ['customerEmail'] }
  );
  const db = openStore(':memory:');
  const adminToken = issueCredential(db, 'admin', 'admin');
  const agentToken = issueCredential(db, 'demo-agent', 'agent');
  const { app } = createApp(db, validateConfig(config), randomBytes(32).toString('hex'));
  serveConsole(app, resolve(root, 'dist'));
  const server = app.listen(0, '127.0.0.1');
  const url = await listen(server);
  async function stop() {
    server.closeAllConnections(); upstream.closeAllConnections();
    await Promise.all([new Promise<void>(r => server.close(() => r())), new Promise<void>(r => upstream.close(() => r()))]);
    db.close();
  }
  return { url, adminToken, agentToken, stop, app, db };
}

export async function runInteractiveDemo(openBrowser = true) {
  const demo = await startInteractiveDemo();
  const client = new WorkerZero(demo.url, demo.agentToken);
  console.log('WorkerZero interactive demo — all actions are simulated');
  console.log('Dashboard: ' + demo.url);
  console.log('Temporary administrator token: ' + demo.adminToken);
  console.log('Paste the token into the dashboard. Press Ctrl+C to stop.');
  if (openBrowser) {
    const [command, args] = process.platform === 'win32' ? ['rundll32.exe', ['url.dll,FileProtocolHandler', demo.url]] :
      process.platform === 'darwin' ? ['open', [demo.url]] : ['xdg-open', [demo.url]];
    const browser = spawn(command, args, { stdio: 'ignore', detached: true });
    browser.on('error', () => console.log('Open the dashboard URL manually.'));
    browser.unref();
  }
  const stop = () => { void demo.stop().finally(() => process.exit(0)); };
  process.once('SIGINT', stop); process.once('SIGTERM', stop);
  let active = false;
  const run = async () => {
    active = true;
    try { await scenario(client); }
    finally { active = false; }
  };
  demo.app.locals.interactiveDemo = true;
  demo.app.post('/demo/reset', (req, res) => {
    if (req.get('Authorization') !== 'Bearer ' + demo.adminToken) return void res.sendStatus(403);
    if (active) return void res.status(409).json({ error: 'Finish the pending review and wait for the loop to stop first.' });
    demo.db.transaction(() => {
      demo.db.exec("DELETE FROM decision_context; DELETE FROM events; DELETE FROM executions; DELETE FROM usage; DELETE FROM guard_budget; UPDATE credentials SET locked=0 WHERE id='demo-agent'");
    })();
    void run().catch(() => console.error('Demo failed. Restart the CLI to try again.'));
    res.json({ ok: true });
  });
  await run();
}

async function scenario(client: WorkerZero) {
  const read = await client.execute('read_ticket', { ticketId: 'T-101' });
  console.log('Read ticket:', read.state);
  const blocked = await client.execute('delete_database', {});
  console.log('Delete database:', blocked.state, blocked.reason);
  const mail = await client.execute('send_mass_email', { recipients: 10000 });
  console.log('Mock Gmail bulk send:', mail.state, mail.reason);
  const report = await client.execute('issue_refund', { amount: 4500, customerEmail: 'private@example.test' });
  console.log('Simulated $4,500 refund:', report.state, '— review in Approvals.');
  console.log('Execution ID:', report.id);
  try {
    const outcome = await client.wait(report.id, 30 * 60_000);
    console.log('Refund:', outcome.state);
    for (let i = 0; i < 6; i++) {
      const execution = await client.execute('read_ticket', { ticketId: 'T-101' });
      console.log('Repeated call:', execution.state, execution.reason);
      if (execution.state === 'blocked') break;
    }
  } catch (error) { console.log((error as Error).message); }
  console.log('Inspect the execution history. Press Ctrl+C to stop.');
}
