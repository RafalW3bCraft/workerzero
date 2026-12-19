import { canonical, type Config, type Tool, validateArgs } from './config.js';
import { isDangerous } from './guard-policy.js';
import type { Store } from './store.js';

export type Estimate = { tokens: number; micros: number };
export type Snapshot = {
  locked: boolean;
  calls: number;
  total: number;
  budget: Estimate;
  estimate?: Estimate;
  valid: boolean;
};

export function readContext(db: Store, agent: string, name: string, now: number) {
  const identity = db.prepare("SELECT locked FROM credentials WHERE id=? AND role='agent'").get(agent) as { locked: number } | undefined;
  const usage = db.prepare('SELECT started,calls,total FROM usage WHERE agent=? AND tool=?').get(agent, name) as
    { started: number; calls: number; total: number } | undefined;
  const budget = db.prepare('SELECT tokens,micros FROM guard_budget WHERE agent=?').get(agent) as Estimate | undefined;
  return {
    locked: !identity || !!identity.locked,
    calls: usage && now - usage.started < 60_000 ? usage.calls : 0,
    total: usage?.total ?? 0,
    budget: budget ?? { tokens: 0, micros: 0 }
  };
}

export function snapshot(db: Store, agent: string, name: string, tool: Tool | undefined, args: unknown, now: number, estimate?: Estimate): Snapshot {
  return { ...readContext(db, agent, name, now), valid: !!tool && validateArgs(tool, args), estimate };
}

export function limitReason(agent: string, tool: Tool | undefined, context: Pick<Snapshot, 'locked' | 'total' | 'calls' | 'estimate'>) {
  if (context.locked) return 'AGENT_LOCKED';
  if (!tool) return 'UNKNOWN_TOOL';
  if (tool.denied || !tool.agents.includes(agent)) return 'TOOL_DENIED';
  if (context.total >= tool.quota) return 'QUOTA_EXCEEDED';
  const cap = context.estimate ? Math.min(20, tool.callsPerMinute) : tool.callsPerMinute;
  if (context.calls >= cap) return 'RATE_LIMIT_EXCEEDED';
  return null;
}

export function decide(agent: string, tool: Tool | undefined, context: Snapshot) {
  const { estimate, budget } = context;
  const block = (reason: string) => ({ decision: 'BLOCK' as const, reason });
  const reason = limitReason(agent, tool, context);
  if (reason) return block(reason);
  if (estimate && (tool!.connector || isDangerous(tool!.name))) return block('TOOL_DENIED');
  if (!context.valid) return block('INVALID_ARGUMENTS');
  if (estimate && (budget.tokens + estimate.tokens > 5000 || budget.micros + estimate.micros > 5_000_000)) {
    return block('BUDGET_EXCEEDED');
  }
  return tool!.approval ? { decision: 'PENDING' as const, reason: 'APPROVAL_REQUIRED' }
    : { decision: 'ALLOW' as const, reason: 'POLICY_PASS' };
}

export function diffPolicies(before: Config, after: Config) {
  const changes: { tool: string; field: string; before: unknown; after: unknown }[] = [];
  const keys = new Set([...before.tools, ...after.tools].map(t => t.name));
  if (before.retentionDays !== after.retentionDays) {
    changes.push({ tool: 'Gateway', field: 'retentionDays', before: before.retentionDays, after: after.retentionDays });
  }
  for (const tool of keys) {
    const old = before.tools.find(t => t.name === tool);
    const next = after.tools.find(t => t.name === tool);
    const access = (t?: Tool) => !t ? 'Unregistered' : t.denied ? 'Blocked' : t.approval ? 'Approval required' : 'Allowed';
    if (access(old) !== access(next)) changes.push({ tool, field: 'access', before: access(old), after: access(next) });
    for (const field of ['agents','callsPerMinute','quota','redact','fields','resultFields','url','credentialEnv','method','connector','approval','denied'] as const) {
      const normalize = (t?: Tool) => {
        const value = t?.[field];
        if (Array.isArray(value)) return [...value].sort();
        return value ?? (t && (field === 'approval' || field === 'denied') ? false : null);
      };
      const previous = normalize(old), proposed = normalize(next);
      if (canonical(previous) !== canonical(proposed)) changes.push({ tool, field, before: previous, after: proposed });
    }
  }
  return changes;
}
