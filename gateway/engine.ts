import { randomUUID, createHmac } from 'node:crypto';
import { canonical, hash, sanitize, type Config } from './config.js';
import { audit, type Store } from './store.js';
import { evaluate, reserve } from './policy.js';
import { dispatch } from './transport.js';
import { redactPatterns } from './guard-policy.js';
import { decide, snapshot, readContext, type Estimate, type Snapshot } from './decisions.js';
import type { ApprovalNotice } from './notifications.js';

export class ApiError extends Error { constructor(public status: number, message: string) { super(message); } }
export class Engine {
  version: string;
  constructor(public db: Store, public config: Config, private fingerprintKey: string, public now = () => Date.now(), private notify?: (notice: ApprovalNotice) => Promise<void>) {
    this.version = hash(canonical(config));
    db.prepare('INSERT OR IGNORE INTO policies VALUES(?,?,?)').run(this.version, canonical(config), now());
    db.transaction(() => {
      for (const e of db.prepare("SELECT id FROM executions WHERE state='running'").all() as any[]) this.change(e.id, 'unknown', 'PROCESS_INTERRUPTED');
    })();
    this.expire();
  }
  get(id: string) { return this.db.prepare('SELECT * FROM executions WHERE id=?').get(id) as any; }
  view(e: any) {
    if (!e) throw new ApiError(404, 'Execution not found');
    const { fingerprint, idem, args, result, ...rest } = e;
    return { ...rest, arguments: JSON.parse(args), result: result ? JSON.parse(result) : null };
  }
  change(id: string, state: string, reason: string, result?: unknown) {
    this.db.prepare('UPDATE executions SET state=?,reason=?,updated=?,result=? WHERE id=?').run(state, reason, this.now(), result ? JSON.stringify(result) : null, id);
    audit(this.db, id, `${state}:${reason}`, this.now());
  }
  expire() {
    this.db.transaction(() => {
      for (const e of this.db.prepare("SELECT id FROM executions WHERE state='pending' AND expires<=?").all(this.now()) as any[]) this.change(e.id, 'expired', 'APPROVAL_EXPIRED');
    })();
  }
  check(agent: string, toolName: string, args: unknown, estimate?: Estimate) {
    const t = this.config.tools.find(t => t.name === toolName);
    const outcome = decide(agent, t, snapshot(this.db, agent, toolName, t, args, this.now(), estimate));
    if (outcome.decision === 'BLOCK') return outcome;
    const clean = sanitize(t!, args as Record<string, unknown>);
    return { ...outcome, arguments: estimate ? redactPatterns(clean) : clean };
  }
  replay(row: any, draft = this.config, live = false) {
    const saved = this.db.prepare('SELECT snapshot FROM decision_context WHERE execution=?').get(row.id) as { snapshot: string } | undefined;
    const unavailable = { decision: 'UNAVAILABLE', reason: 'CONTEXT_NOT_RETAINED' };
    if (!saved) return { original: { decision: 'UNAVAILABLE', reason: row.reason }, evaluation: unavailable };
    const context: Snapshot = JSON.parse(saved.snapshot);
    const historical = row.policy === this.version ? this.config : JSON.parse(
      (this.db.prepare('SELECT config FROM policies WHERE version=?').get(row.policy) as { config: string }).config
    ) as Config;
    const previous = historical.tools.find(t => t.name === row.tool);
    const tool = draft.tools.find(t => t.name === row.tool);
    const original = decide(row.agent, previous, context);
    // Only the original schema validation result is retained, never the blocked input.
    if (tool && (tool.connector !== previous?.connector || canonical(previous?.fields) !== canonical(tool.fields))) {
      return { original, evaluation: { decision: 'UNAVAILABLE', reason: 'SCHEMA_CHANGED' } };
    }
    const inputs = live ? { ...context, ...readContext(this.db, row.agent, row.tool, this.now()) } : context;
    return { original, evaluation: decide(row.agent, tool, inputs) };
  }
  async submit(agent: string, body: any, idem: string, guard?: { tokens: number; micros: number }) {
    if (!body || typeof body.tool !== 'string' || !/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(body.tool) || Object.keys(body).some(k => !['tool', 'arguments'].includes(k))) throw new ApiError(400, 'Expected tool and arguments');
    if (!/^[A-Za-z0-9_-]{8,128}$/.test(idem)) throw new ApiError(400, 'Idempotency-Key must contain 8–128 letters, digits, underscores or hyphens');
    const fingerprint = createHmac('sha256', this.fingerprintKey).update(canonical(guard ? { body, guard } : body)).digest('hex');
    const e = this.db.transaction(() => {
      const old = this.db.prepare('SELECT * FROM executions WHERE agent=? AND idem=?').get(agent, idem) as any;
      if (old) { if (old.fingerprint !== fingerprint) throw new ApiError(409, 'Idempotency key already used for another request'); return { row: old, fresh: false }; }
      const now = this.now();
      const t = this.config.tools.find(t => t.name === body.tool);
      const context = snapshot(this.db, agent, body.tool, t, body.arguments, now, guard);
      const decision = decide(agent, t, context);
      const blocked = decision.decision === 'BLOCK';
      if (!blocked && guard) {
        this.db.prepare(`INSERT INTO guard_budget VALUES(?,?,?) ON CONFLICT(agent) DO UPDATE SET tokens=tokens+excluded.tokens,micros=micros+excluded.micros`).run(agent, guard.tokens, guard.micros);
      }
      const clean = blocked ? {} : sanitize(t!, body.arguments);
      const args = guard ? redactPatterns(clean) : clean;
      const state = blocked ? 'blocked' : t!.approval ? 'pending' : guard ? 'authorized' : 'running';
      const reason = decision.reason;
      if (['QUOTA_EXCEEDED', 'RATE_LIMIT_EXCEEDED', 'BUDGET_EXCEEDED'].includes(reason)) this.db.prepare('UPDATE credentials SET locked=1 WHERE id=?').run(agent);
      // Pending requests consume call budget too, preventing approval-queue floods.
      if (!blocked) reserve(this.db, agent, body.tool, now);
      const id = randomUUID();
      this.db.prepare('INSERT INTO executions VALUES(?,?,?,?,?,?,?,?,?,?,?,?,NULL,?)').run(id, agent, idem, fingerprint, body.tool, JSON.stringify(args), this.version, state, reason, now, now, now + 30 * 60_000, guard ? 'guard' : 'gateway');
      this.db.prepare('INSERT INTO decision_context VALUES(?,?)').run(id, JSON.stringify(context));
      audit(this.db, id, `${state}:${reason}`, now);
      return { row: this.get(id), fresh: true };
    }).immediate();
    if (e.fresh && e.row.state === 'running') await this.execute(e.row);
    if (e.fresh && e.row.state === 'pending' && this.notify) {
      const { id, tool, agent } = e.row;
      void Promise.resolve().then(() => this.notify!({ id, tool, agent })).catch(() => {
        console.warn('WorkerZero approval notification failed');
      });
    }
    return this.view(this.get(e.row.id));
  }
  async execute(e: any) {
    const t = this.config.tools.find(t => t.name === e.tool)!;
    const result = await dispatch(t, JSON.parse(e.args), e.id);
    this.db.transaction(() => this.change(e.id, result.state, result.reason, result.result))();
  }
  async resolve(id: string, approve: boolean) {
    const row = this.db.transaction(() => {
      const e = this.get(id);
      if (!e) throw new ApiError(404, 'Execution not found');
      if (e.state !== 'pending') throw new ApiError(409, 'Approval already resolved');
      if (e.expires <= this.now()) { this.change(id, 'expired', 'APPROVAL_EXPIRED'); return null; }
      if (!approve) { this.change(id, 'denied', 'ADMIN_DENIED'); return null; }
      if (e.policy !== this.version) { this.change(id, 'blocked', 'POLICY_CHANGED'); return null; }
      const registered = this.config.tools.find(t => t.name === e.tool);
      const t = registered && e.mode === 'guard' ? { ...registered, callsPerMinute: Math.min(20, registered.callsPerMinute) } : registered;
      // The pending request already reserved one slot. Exclude its own reservation
      // when rechecking quota, while still checking current lock and permissions.
      const usage = this.db.prepare('SELECT * FROM usage WHERE agent=? AND tool=?').get(e.agent, e.tool) as any;
      const ownRateReservation = usage && e.created >= usage.started && this.now() - usage.started < 60_000;
      // Recheck both limits independently: clearing a quota result must not skip rate checks.
      let reason = evaluate(this.db, e.agent, t, this.now());
      if (reason === 'QUOTA_EXCEEDED' && usage?.total === t!.quota) reason = null;
      if (!reason && usage && this.now() - usage.started < 60_000 && usage.calls >= t!.callsPerMinute && !ownRateReservation) reason = 'RATE_LIMIT_EXCEEDED';
      if (reason === 'RATE_LIMIT_EXCEEDED' && ownRateReservation && usage.calls <= t!.callsPerMinute) reason = null;
      if (reason) { this.change(id, 'blocked', reason); return null; }
      if (!ownRateReservation) {
        this.db.prepare(`UPDATE usage SET calls=CASE WHEN ?-started>=60000 THEN 1 ELSE calls+1 END,
          started=CASE WHEN ?-started>=60000 THEN ? ELSE started END WHERE agent=? AND tool=?`).run(this.now(), this.now(), this.now(), e.agent, e.tool);
      }
      if (e.mode === 'guard') {
        this.change(id, 'authorized', 'ADMIN_APPROVED');
        return null;
      }
      this.change(id, 'running', 'ADMIN_APPROVED');
      return this.get(id);
    }).immediate();
    if (row) await this.execute(row);
    return this.view(this.get(id));
  }
}
