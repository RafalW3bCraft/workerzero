import { readFileSync, writeFileSync, existsSync, renameSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import Database from 'better-sqlite3';
const mode = process.argv[2];
if (mode === 'init') {
  // Copy an alpha volume with SQLite's backup API so committed WAL data is included.
  const legacy = 'data/workerzero.sqlite';
  const destination = process.env.DB_PATH;
  if (destination && !existsSync(destination) && existsSync(legacy) && existsSync('data/credentials.json')) {
    const old = new Database(legacy, { readonly: true, fileMustExist: true });
    try { await old.backup(destination + '.migrating'); } finally { old.close(); }
    renameSync(destination + '.migrating', destination);
  }
  await import('./setup.js');
  const secrets = JSON.parse(readFileSync('data/credentials.json', 'utf8'));
  writeFileSync('/agent-secrets/token', secrets.agentToken, { mode: 0o600 });
  if (!existsSync('/upstream-secrets/token')) writeFileSync('/upstream-secrets/token', randomBytes(32).toString('hex'), { mode: 0o600 });
} else if (mode === 'gateway') {
  process.env.WZ_UPSTREAM_TOKEN = readFileSync('/upstream-secrets/token', 'utf8');
  process.env.NODE_ENV = 'production';
  const bundlePath = '../dist/server.js';
  await import(bundlePath);
} else if (mode === 'upstream') {
  const { demoUpstream } = await import('../demo/upstream.js');
  demoUpstream(readFileSync('/upstream-secrets/token', 'utf8')).listen(4001, '0.0.0.0');
} else if (mode === 'agent' || mode === 'boundary') {
  process.env.WZ_AGENT_TOKEN = readFileSync('/agent-secrets/token', 'utf8');
  if (mode === 'boundary') {
    let blocked = false;
    try { await fetch('http://upstream:4001/tickets/read', { signal: AbortSignal.timeout(3000) }); } catch { blocked = true; }
    if (!blocked) throw Error('Isolation failed: agent reached upstream directly');
    const r = await fetch(process.env.WZ_URL + '/v1/executions', { method: 'POST', headers: { Authorization: 'Bearer ' + process.env.WZ_AGENT_TOKEN, 'Content-Type': 'application/json', 'Idempotency-Key': randomBytes(16).toString('hex') }, body: JSON.stringify({ tool: 'read_ticket', arguments: { ticketId: 'T-101' } }) });
    if ((await r.json()).state !== 'succeeded') throw Error('Gateway execution failed');
    console.log('PASS: direct upstream unreachable; protected gateway execution succeeds.');
  } else await import('../demo/agent.js');
}
