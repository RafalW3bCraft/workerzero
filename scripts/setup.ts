import 'dotenv/config';
import { existsSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { openStore, issueCredential } from '../gateway/store.js';
import { dbPath } from '../gateway/paths.js';
import { hash } from '../gateway/config.js';
const dir = process.env.WZ_DATA_DIR || 'data';
mkdirSync(dir, { recursive: true });
const file = path.join(dir, 'credentials.json');
const database = dbPath();
if (existsSync(file)) {
  if (!existsSync(database)) throw Error('Existing credentials have no database at ' + database + '. Restore DB_PATH or use a new WZ_DATA_DIR.');
  const db = openStore(database);
  const { adminToken } = JSON.parse(readFileSync(file, 'utf8'));
  const match = db.prepare("SELECT 1 FROM credentials WHERE id='admin' AND digest=?").get(hash(adminToken));
  db.close();
  if (!match) throw Error('Existing credentials do not match the database at ' + database);
  console.log('Already initialized: ' + file + '. Existing credentials preserved.');
}
else {
  mkdirSync(path.dirname(database), { recursive: true });
  const db = openStore(database);
  if (db.prepare('SELECT 1 FROM credentials LIMIT 1').get()) {
    db.close();
    throw Error('Restore the credentials file for this database before running setup.');
  }
  const adminToken = issueCredential(db, 'admin', 'admin');
  const agentToken = issueCredential(db, 'demo-agent', 'agent');
  writeFileSync(file, JSON.stringify({ adminToken, agentToken, fingerprintKey: randomBytes(32).toString('hex') }, null, 2), { mode: 0o600, flag: 'wx' });
  db.close();
  console.log('Created ' + file + '. Copy adminToken into the local dashboard. Keep this file private.');
}
