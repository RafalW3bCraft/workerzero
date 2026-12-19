import 'dotenv/config';
import path from 'node:path';
import { mkdirSync, readFileSync, openSync, closeSync, unlinkSync } from 'node:fs';
import { createApp } from './gateway/app.js';
import { serveConsole } from './gateway/console.js';
import { loadConfig } from './gateway/config.js';
import { openStore } from './gateway/store.js';
import { dbPath } from './gateway/paths.js';
import { approvalNotifier } from './gateway/notifications.js';

const dir = process.env.WZ_DATA_DIR || 'data';
mkdirSync(dir, { recursive: true });
const database = dbPath();
mkdirSync(path.dirname(database), { recursive: true });
const lock = database + '.lock';
let lockFd: number;
try { lockFd = openSync(lock, 'wx'); }
catch { throw Error('Database locked. Confirm the old gateway is stopped before removing ' + lock); }
process.on('exit', () => { try { closeSync(lockFd); unlinkSync(lock); } catch {} });
const db = openStore(database);
const secrets = JSON.parse(readFileSync(path.join(dir, 'credentials.json'), 'utf8'));
const config = loadConfig(process.env.WZ_CONFIG || 'config/tools.json');
const { app, engine } = createApp(db, config, secrets.fingerprintKey, undefined, approvalNotifier(process.env.WZ_APPROVAL_WEBHOOK));
serveConsole(app);
const server = app.listen(Number(process.env.PORT || 3000), process.env.HOST || '127.0.0.1', () => console.log('WorkerZero listening on port ' + (process.env.PORT || 3000)));
const interval = setInterval(() => {
  engine.expire();
  db.prepare('DELETE FROM decision_context WHERE execution IN (SELECT id FROM executions WHERE updated<?)').run(Date.now() - config.retentionDays * 86400000);
  db.prepare('DELETE FROM events WHERE created<?').run(Date.now() - config.retentionDays * 86400000);
  db.prepare("UPDATE executions SET args='{}',result=NULL WHERE updated<? AND state NOT IN ('pending','running')").run(Date.now() - config.retentionDays * 86400000);
}, 60_000);
function stop() { clearInterval(interval); server.close(() => { db.close(); process.exit(0); }); setTimeout(() => process.exit(1), 12000).unref(); }
process.on('SIGINT', stop); process.on('SIGTERM', stop);
