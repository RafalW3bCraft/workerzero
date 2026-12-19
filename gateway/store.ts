import Database from 'better-sqlite3';
import { randomBytes } from 'node:crypto';
import { hash } from './config.js';

export function openStore(file: string) {
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('busy_timeout = 5000');
  db.pragma('foreign_keys = ON');
  db.exec(`
    CREATE TABLE IF NOT EXISTS migrations(version INTEGER PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS credentials(id TEXT PRIMARY KEY, role TEXT NOT NULL, digest TEXT NOT NULL UNIQUE, locked INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS policies(version TEXT PRIMARY KEY, config TEXT NOT NULL, created INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS executions(
      id TEXT PRIMARY KEY, agent TEXT NOT NULL, idem TEXT NOT NULL, fingerprint TEXT NOT NULL,
      tool TEXT NOT NULL, args TEXT NOT NULL, policy TEXT NOT NULL, state TEXT NOT NULL, reason TEXT NOT NULL,
      created INTEGER NOT NULL, updated INTEGER NOT NULL, expires INTEGER NOT NULL, result TEXT,
      UNIQUE(agent, idem));
    CREATE TABLE IF NOT EXISTS usage(agent TEXT NOT NULL, tool TEXT NOT NULL, started INTEGER NOT NULL, calls INTEGER NOT NULL, total INTEGER NOT NULL, PRIMARY KEY(agent, tool));
    CREATE TABLE IF NOT EXISTS events(seq INTEGER PRIMARY KEY AUTOINCREMENT, execution TEXT, kind TEXT NOT NULL, created INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS events_created ON events(created);
    CREATE INDEX IF NOT EXISTS events_execution ON events(execution,seq);
    CREATE INDEX IF NOT EXISTS executions_created ON executions(created);
    CREATE TABLE IF NOT EXISTS decision_context(
      execution TEXT PRIMARY KEY REFERENCES executions(id), snapshot TEXT NOT NULL
    );
    INSERT OR IGNORE INTO migrations VALUES(3);
    INSERT OR IGNORE INTO migrations VALUES(1);
  `);
  db.transaction(() => {
    if (db.prepare('SELECT 1 FROM migrations WHERE version=2').get()) return;
    db.exec(`
      ALTER TABLE executions ADD COLUMN mode TEXT NOT NULL DEFAULT 'gateway';
      CREATE TABLE guard_budget(agent TEXT PRIMARY KEY, tokens INTEGER NOT NULL, micros INTEGER NOT NULL);
      INSERT INTO migrations VALUES(2);
    `);
  }).immediate();
  return db;
}
export type Store = ReturnType<typeof openStore>;
export function issueCredential(db: Store, id: string, role: 'admin' | 'agent') {
  const token = `wz_${randomBytes(32).toString('hex')}`;
  db.prepare('INSERT INTO credentials(id,role,digest) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET digest=excluded.digest').run(id, role, hash(token));
  return token;
}
export function audit(db: Store, execution: string | null, kind: string, now = Date.now()) {
  db.prepare('INSERT INTO events(execution,kind,created) VALUES(?,?,?)').run(execution, kind, now);
}
