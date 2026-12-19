import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import express from 'express';
import { createApp } from '../gateway/app.js';
import { loadConfig } from '../gateway/config.js';
import { issueCredential, openStore } from '../gateway/store.js';
import { WorkerZero } from '../sdk/typescript.js';

// The adapter owns the database connection. No SQL, identifiers or flags come from the agent.
const psql = promisify(execFile);
const token = randomBytes(32).toString('hex');
process.env.DATABASE_PROXY_TOKEN = token;
const adapter = express();
let databaseCalls = 0;
adapter.use((req, res, next) => {
  if (req.get('authorization') !== 'Bearer ' + token) return void res.sendStatus(401);
  databaseCalls++;
  next();
});
adapter.post('/schema', async (_req, res) => {
  try {
    const query = "SELECT string_agg(column_name, ',' ORDER BY ordinal_position) FROM information_schema.columns WHERE table_schema='pg_catalog' AND table_name='pg_tables'";
    const { stdout } = await psql('psql', ['-X', '-w', '-At', '-v', 'ON_ERROR_STOP=1', '-c', query],
      { timeout: 5000, env: { ...process.env, PGOPTIONS: '-c default_transaction_read_only=on' } });
    res.json({ columns: stdout.trim() });
  } catch { res.status(503).json({ error: 'Check psql and PG connection settings.' }); }
});
const upstream = adapter.listen(0, '127.0.0.1');
await once(upstream, 'listening');
const config = loadConfig('config/templates/database.json');
const address = upstream.address();
if (!address || typeof address === 'string') throw Error('Adapter startup failed');
for (const tool of config.tools) tool.url = 'http://127.0.0.1:' + address.port + new URL(tool.url).pathname;
config.tools[0].fields = {};
const db = openStore(':memory:');
const credential = issueCredential(db, 'database-agent', 'agent');
const { app } = createApp(db, config, randomBytes(32).toString('hex'));
const gateway = app.listen(0, '127.0.0.1');
await once(gateway, 'listening');
try {
  const listener = gateway.address();
  if (!listener || typeof listener === 'string') throw Error('Gateway startup failed');
  const client = new WorkerZero('http://127.0.0.1:' + listener.port, credential);
  const read = await client.execute('read_schema', {});
  assert.equal(read.state, 'succeeded', 'Check your local PostgreSQL connection and psql installation');
  assert.match(String(read.result?.columns), /tablename/);
  const blocked = await client.execute('delete_database', {});
  assert.equal(blocked.reason, 'TOOL_DENIED');
  assert.equal(databaseCalls, 1);
  console.log('Read pg_tables column metadata. Blocked database deletion before dispatch.');
} finally {
  gateway.close(); upstream.close(); db.close();
}
