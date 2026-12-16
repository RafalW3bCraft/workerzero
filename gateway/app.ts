import express from 'express';
import { canonical, hash, type Config } from './config.js';
import { audit, issueCredential, type Store } from './store.js';
import { ApiError, Engine } from './engine.js';
import { randomUUID } from 'node:crypto';

export function createApp(db: Store, config: Config, key: string, now = () => Date.now()) {
  const app = express();
  const engine = new Engine(db, config, key, now);
  app.disable('x-powered-by');
  app.set('query parser', 'simple');
  app.use((_req, res, next) => {
    res.set({ 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY' }); next();
  });
  app.get('/health', (_req, res) => res.json({ ok: true }));
  app.get('/ready', (_req, res) => {
    try { db.prepare('SELECT 1').get(); const ok = config.tools.every(t => !t.credentialEnv || !!process.env[t.credentialEnv]); res.status(ok ? 200 : 503).json({ ok }); }
    catch { res.status(503).json({ ok: false }); }
  });
  const auth: express.RequestHandler = (req, res, next) => {
    const token = req.headers.authorization?.match(/^Bearer (\S+)$/)?.[1];
    const identity = token && db.prepare('SELECT id,role,locked FROM credentials WHERE digest=?').get(hash(token));
    if (!identity) return void res.status(401).json({ error: 'Valid bearer credential required' });
    res.locals.identity = identity; next();
  };
  const admin: express.RequestHandler = (_req, res, next) => {
    if (res.locals.identity.role !== 'admin') return void res.status(403).json({ error: 'Administrator credential required' }); next();
  };
  app.use(['/v1', '/intercept', '/approvals'], auth, express.json({ limit: '32kb', strict: true, inflate: false }));
  app.use(['/v1/admin', '/approvals/:id/approve'], admin);
  const wrap = (fn: (req: express.Request, res: express.Response) => any): express.RequestHandler => (req, res, next) => { Promise.resolve().then(() => fn(req, res)).catch(next); };
  app.post('/v1/executions', wrap(async (req, res) => {
    if (res.locals.identity.role !== 'agent') throw new ApiError(403, 'Use an agent credential to execute tools');
    engine.expire();
    const e = await engine.submit(res.locals.identity.id, req.body, req.get('Idempotency-Key') ?? '');
    res.status(e.state === 'pending' || e.state === 'running' ? 202 : e.state === 'blocked' ? 403 : 200).json(e);
  }));
  app.get('/v1/executions/:id', wrap((req, res) => {
    engine.expire();
    const e = engine.get(req.params.id);
    if (!e || res.locals.identity.role !== 'admin' && e.agent !== res.locals.identity.id) throw new ApiError(404, 'Execution not found');
    res.json(engine.view(e));
  }));
  app.post('/intercept', wrap(async (req, res) => {
    if (res.locals.identity.role !== 'agent') throw new ApiError(403, 'Use an agent credential');
    if (req.body?.mode === 'guard') {
      const { toolName, toolArgs, usage } = req.body;
      const tokens = usage?.tokens ?? 0;
      const usd = usage?.costUsd ?? 0;
      const micros = Math.ceil(usd * 1e6);
      if (!Number.isSafeInteger(tokens) || tokens < 0 || typeof usd !== 'number' || usd < 0 || !Number.isSafeInteger(micros)) {
        throw new ApiError(400, 'Expected non-negative token and cost estimates');
      }
      engine.expire();
      const e = await engine.submit(res.locals.identity.id, { tool: toolName, arguments: toolArgs }, req.get('Idempotency-Key') ?? randomUUID(), { tokens, micros });
      if (e.state === 'pending') return res.status(202).json({ decision: 'PENDING', approvalId: e.id });
      if (e.state !== 'authorized') return res.json({ decision: 'BLOCK', reason: e.reason });
      const redacted = canonical(e.arguments) !== canonical(toolArgs);
      return res.json({ decision: redacted ? 'REDACT' : 'ALLOW', ...(redacted ? { sanitizedArgs: e.arguments } : {}) });
    }
    res.set('Deprecation', 'true').json({ ...engine.check(res.locals.identity.id, req.body?.toolName, req.body?.toolArgs), advisoryOnly: true, message: 'Deprecated: use /v1/executions for enforced tool execution.' });
  }));
  app.get('/approvals/:id/status', wrap((req, res) => {
    engine.expire();
    const e = engine.get(req.params.id);
    if (!e || e.mode !== 'guard' || e.agent !== res.locals.identity.id) throw new ApiError(404, 'Approval not found');
    if (e.state === 'pending') return res.json({ status: 'pending' });
    if (e.state === 'authorized') {
      if (e.expires <= now()) return res.json({ status: 'expired', reason: 'APPROVAL_EXPIRED' });
      if (e.policy !== engine.version || res.locals.identity.locked) return res.json({ status: 'blocked', reason: 'AUTHORIZATION_CHANGED' });
      return res.json({ status: 'approved', sanitizedArgs: JSON.parse(e.args) });
    }
    res.json({ status: e.state, reason: e.reason });
  }));
  app.post('/approvals/:id/approve', wrap(async (req, res) => {
    if (engine.get(req.params.id)?.mode !== 'guard') throw new ApiError(404, 'Approval not found');
    res.json(await engine.resolve(req.params.id, true));
  }));
  app.get('/v1/admin/agents', (_req, res) => res.json(db.prepare("SELECT id,locked FROM credentials WHERE role='agent'").all().map((a: any) => ({ ...a, usage: db.prepare('SELECT tool,calls,total,started FROM usage WHERE agent=?').all(a.id) }))));
  app.post('/v1/admin/agents', wrap((req, res) => {
    const id = req.body?.id;
    if (typeof id !== 'string' || !/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(id) || id === 'admin') throw new ApiError(400, 'Invalid agent name');
    if (db.prepare('SELECT id FROM credentials WHERE id=?').get(id)) throw new ApiError(409, 'Agent already exists; rotate its credential instead');
    const token = issueCredential(db, id, 'agent'); audit(db, null, 'AGENT_CREATED'); res.status(201).json({ id, token });
  }));
  app.post('/v1/admin/agents/:id/:action', wrap((req, res) => {
    const { id, action } = req.params;
    if (!db.prepare("SELECT id FROM credentials WHERE id=? AND role='agent'").get(id)) throw new ApiError(404, 'Agent not found');
    if (action === 'rotate') { const token = issueCredential(db, id, 'agent'); audit(db, null, 'CREDENTIAL_ROTATED'); return res.json({ id, token }); }
    if (!['lock', 'unlock'].includes(action)) throw new ApiError(404, 'Action not found');
    db.transaction(() => { db.prepare('UPDATE credentials SET locked=? WHERE id=?').run(action === 'lock' ? 1 : 0, id); audit(db, null, 'AGENT_' + action.toUpperCase()); })();
    res.json({ ok: true });
  }));
  app.get('/v1/admin/policies', (_req, res) => res.json({ policyVersion: engine.version, ...config }));
  app.post('/v1/admin/policies/test', wrap((req, res) => {
    if (typeof req.body?.agent !== 'string' || typeof req.body?.tool !== 'string') throw new ApiError(400, 'Expected agent, tool, arguments');
    res.json(engine.check(req.body.agent, req.body.tool, req.body.arguments));
  }));
  app.get('/v1/admin/executions', wrap((req, res) => {
    engine.expire();
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));
    const offset = Math.max(0, Number(req.query.offset) || 0);
    if (!Number.isInteger(limit) || !Number.isInteger(offset)) throw new ApiError(400, 'Invalid pagination');
    const filter = req.query.state === 'pending' ? " WHERE state='pending'" : '';
    const total = (db.prepare('SELECT COUNT(*) AS n FROM executions' + filter).get() as any).n;
    res.json({ total, items: db.prepare('SELECT * FROM executions' + filter + ' ORDER BY created DESC,rowid DESC LIMIT ? OFFSET ?').all(limit, offset).map(e => engine.view(e)) });
  }));
  app.get('/v1/admin/audit', wrap((req, res) => {
    const cursor = Number(req.query.after) || 0;
    if (!Number.isSafeInteger(cursor) || cursor < 0) throw new ApiError(400, 'Invalid cursor');
    const items = db.prepare('SELECT * FROM events WHERE seq>? ORDER BY seq LIMIT 100').all(cursor) as any[];
    res.json({ items, next: items.at(-1)?.seq ?? cursor });
  }));
  app.post('/v1/admin/approvals/:id/:action', wrap(async (req, res) => {
    if (!['approve', 'deny'].includes(req.params.action)) throw new ApiError(404, 'Action not found');
    res.json(await engine.resolve(req.params.id, req.params.action === 'approve'));
  }));
  // Same-origin authenticated polling replaces the prototype's open WebSocket stream.
  app.use(['/v1', '/intercept', '/approvals'], (_req, res) => res.status(404).json({ error: 'Endpoint not found' }));
  app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const status = err instanceof ApiError ? err.status : err.type === 'entity.too.large' ? 413 : err.type === 'encoding.unsupported' ? 415 : err instanceof SyntaxError ? 400 : 500;
    res.status(status).json({ error: err instanceof ApiError ? err.message : status === 500 ? 'Internal failure; do not automatically retry' : 'Invalid request body' });
  });
  return { app, engine };
}
