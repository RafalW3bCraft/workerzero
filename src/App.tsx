import ConnectPage from './components/ConnectPage.js';
import ApprovalSummary from './components/ApprovalSummary.js';
import ExecutionHistory, { explain } from './components/ExecutionHistory.js';
import PolicyEditor from './components/PolicyEditor.js';
import './flight-recorder.css';
import { useCallback, useEffect, useState, useRef } from 'react';
type Execution = { id: string; agent: string; tool: string; state: string; reason: string; created: number; updated: number; expires: number; policy: string; mode: 'guard' | 'gateway'; arguments: Record<string, unknown>; result: unknown };
const pages = ['Activity', 'Agents', 'Policies', 'Approvals', 'Setup', 'Settings'];
const pretty = (v: unknown) => JSON.stringify(v, null, 2);
export default function App() {
  const [token, setToken] = useState('');
  const [entry, setEntry] = useState('');
  const [page, setPage] = useState('Activity');
  const [error, setError] = useState('');
  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [executions, setExecutions] = useState<Execution[]>([]);
  const [pending, setPending] = useState<Execution[]>([]);
  const [agents, setAgents] = useState<any[]>([]);
  const [policy, setPolicy] = useState<any>(null);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<Execution | null>(null);
  const [agentName, setAgentName] = useState('');
  const [issued, setIssued] = useState('');
  const [sample, setSample] = useState(pretty({ agent: 'demo-agent', tool: 'read_ticket', arguments: { ticketId: 'T-101' } }));
  const [testResult, setTestResult] = useState('');
  const [light, setLight] = useState(false);
  const [grouped, setGrouped] = useState(true);
  const [filters, setFilters] = useState({ search: '', agent: '', tool: '', state: '' });
  const [expanded, setExpanded] = useState('');
  const sequence = useRef(0);
  function filter(key: keyof typeof filters, value: string) {
    setOffset(0);
    setFilters(current => ({ ...current, [key]: value }));
  }
  const api = useCallback(async (path: string, body?: unknown, credential = token, extraHeaders = {}) => {
    const r = await fetch(path, { method: body === undefined ? 'GET' : 'POST', headers: { Authorization: 'Bearer ' + credential, 'Content-Type': 'application/json', ...extraHeaders }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(15000) });
    const data = await r.json();
    if (!r.ok && !data.id) throw Error(data.error || 'Request failed');
    return data;
  }, [token]);
  const refresh = useCallback(async () => {
    const requestId = ++sequence.current;
    const params = new URLSearchParams({ ...filters, offset: String(offset) });
    try {
      const [e, a, p, q] = await Promise.all([api('/v1/admin/executions?' + params), api('/v1/admin/agents'), api('/v1/admin/policies'), api('/v1/admin/executions?state=pending&limit=100')]);
      if (requestId !== sequence.current) return;
      setExecutions(e.items); setTotal(e.total); setAgents(a); setPolicy(p); setPending(q.items); setConnected(true); setError('');
    } catch (e) { if (requestId !== sequence.current) return; setConnected(false); setError((e as Error).message); }
    finally { if (requestId === sequence.current) setLoading(false); }
  }, [api, offset, filters]);
  useEffect(() => {
    if (!token) return;
    setLoading(true); void refresh();
    const timer = setInterval(() => void refresh(), 3000);
    return () => clearInterval(timer);
  }, [token, refresh]);
  async function action(fn: () => Promise<unknown>) {
    setBusy(true); setError('');
    try { await fn(); await refresh(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  function signOut() { sequence.current++; setPolicy(null); setAgents([]); setTestResult(''); setToken(''); setEntry(''); setIssued(''); setSelected(null); setExecutions([]); setPending([]); setConnected(false); setError(''); }
  const status = (state: string) => <span className={'status ' + state}>{state.replaceAll('_', ' ')}</span>;
  useEffect(() => { document.documentElement.dataset.theme = light ? 'light' : 'dark'; }, [light]);
  const selectedId = selected?.id;
  useEffect(() => {
    if (!selectedId) return;
    let active = true;
    const timer = setInterval(() => {
      api('/v1/executions/' + selectedId).then(execution => {
        if (active) setSelected(execution);
      }).catch(() => {});
    }, 3000);
    return () => { active = false; clearInterval(timer); };
  }, [selectedId, api]);
  const rows = (items: Execution[]) => {
    const groups: Execution[][] = [];
    for (const item of items) {
      const last = groups.at(-1);
      if (grouped && last && last[0].agent === item.agent && last[0].tool === item.tool && last[0].state === item.state && last[0].reason === item.reason) last.push(item);
      else groups.push([item]);
    }
    return <div className="table-wrap"><table><thead><tr><th>Tool / execution</th><th>Agent</th><th>State</th><th>Reason</th><th>Time</th></tr></thead><tbody>{groups.map(group => {
      const e = group[0];
      return <tr key={e.id}><td><button className="text-button" onClick={() => setSelected(e)}>{e.tool}</button><small>{e.id.slice(0, 8)}</small>
        <button className="text-button expand" aria-expanded={expanded === e.id} onClick={() => setExpanded(expanded === e.id ? '' : e.id)}>{expanded === e.id ? 'Hide details' : 'Quick view'}</button>
        {expanded === e.id && <div className="quick-view"><strong>{e.mode} · {e.updated - e.created} ms elapsed</strong><pre>{pretty({ arguments: e.arguments, result: e.result })}</pre></div>}{group.length > 1 && <details><summary>{group.length} similar calls</summary>{group.slice(1).map(item => <button key={item.id} className="text-button grouped-call" onClick={() => setSelected(item)}>{item.id.slice(0, 8)}</button>)}</details>}</td><td>{e.agent}</td><td>{status(e.state)}</td><td>{explain(e.reason)}<small>{e.reason}</small></td><td>{new Date(e.created).toLocaleTimeString()}</td></tr>;
    })}</tbody></table></div>;
  };
  if (!token) return <main className="login"><div className="brand"><span className="logo">W0</span> WorkerZero</div><h1>Control what your<br/>agents can do.</h1><p className="muted">Your local tool gateway. Inspect decisions, approve sensitive actions, and stop runaway calls.</p><form className="card" onSubmit={e => { e.preventDefault(); setToken(entry); setEntry(''); }}><h2>Open your console</h2><label htmlFor="admin-token">Administrator token</label><input id="admin-token" type="password" value={entry} onChange={e => setEntry(e.target.value)} required autoComplete="off"/><button className="primary">Connect to gateway</button><p className="hint">Run <code>npm run setup</code>, then copy <code>adminToken</code> from <code>data/credentials.json</code>. Tokens stay in memory and are cleared when you sign out or reload.</p></form><p className="muted">Self-hosted · Deterministic policies · MIT licensed</p></main>;
  return <div className="shell"><aside><div className="brand"><span className="logo">W0</span> WorkerZero</div><p className="eyebrow">LOCAL GATEWAY</p><nav aria-label="Main navigation">{pages.map(p => <button key={p} className={page === p ? 'nav active' : 'nav'} aria-current={page === p ? 'page' : undefined} onClick={() => { setPage(p); setSelected(null); }}>{p}{p === 'Approvals' && pending.length > 0 && <span className="count">{pending.length}</span>}</button>)}</nav><div className="aside-bottom"><p className="hint">v1 developer preview</p><button onClick={signOut}>Sign out</button></div></aside><main className="workspace"><header><div><p className="eyebrow">WORKSPACE / {selected ? 'EXECUTION' : page.toUpperCase()}</p><h1>{selected ? selected.tool : page}</h1></div><div className="connection" role="status">{loading ? 'Connecting…' : connected ? '● Connected' : '○ Disconnected'}<button onClick={() => void refresh()}>Refresh</button></div></header>
    <div className="inline console-actions"><button onClick={() => setLight(!light)}>{light ? 'Dark theme' : 'Light theme'}</button><button disabled={busy || !connected} onClick={() => { if (confirm('Pause all agents? Running operations may finish. Resume each agent from Agents.')) void action(() => api('/v1/admin/agents/pause-all', {})); }}>Pause all agents</button>{page === 'Activity' && !selected && <button onClick={() => setGrouped(!grouped)}>{grouped ? 'Show every call' : 'Group similar calls'}</button>}{policy?.interactiveDemo && <button disabled={busy || !connected || !!pending.length} onClick={() => void action(async () => {
        await api('/demo/reset', {});
        setFilters({ search: '', agent: '', tool: '', state: '' });
        setOffset(0); setPage('Activity'); setSelected(null); setExpanded('');
      })}>Restart demo</button>}</div>
    {error && <div className="error" role="alert">{error} <button onClick={() => void refresh()}>Retry</button></div>}
    {!connected && !loading && <p className="muted">Check that the gateway is running and your administrator token is valid. Previously loaded data may be stale.</p>}
    {selected ? <><button onClick={() => setSelected(null)}>← Back to {page}</button><section className="card detail"><div className="section-title"><h2>Execution details</h2>{status(selected.state)}</div><dl><dt>Execution</dt><dd>{selected.id}</dd><dt>Agent</dt><dd>{selected.agent}</dd><dt>Decision reason</dt><dd>{selected.reason}</dd><dt>Policy version</dt><dd>{selected.policy}</dd><dt>Created</dt><dd>{new Date(selected.created).toLocaleString()}</dd><dt>Last updated</dt><dd>{new Date(selected.updated).toLocaleString()}</dd></dl><h3>Sanitized arguments</h3><pre>{pretty(selected.arguments)}</pre><h3>Permitted result</h3><pre>{pretty(selected.result)}</pre><button onClick={() => void action(async () => setSelected(await api('/v1/executions/' + selected.id)))}>Refresh execution</button></section></> : <>
    {page === 'Activity' && <><div className="metrics"><div className="card"><p className="muted">Matching executions</p><strong>{total}</strong></div><div className="card"><p className="muted">Pending approvals (up to 100)</p><strong>{pending.length}</strong></div><div className="card"><p className="muted">Registered agents</p><strong>{agents.length}</strong></div></div><section className="card"><div className="section-title"><h2>Agent flight recorder</h2><span className="hint">Refreshes every 3 seconds</span></div><div className="filters">
        <input aria-label="Search executions" placeholder="Search ID, tool, agent or reason" value={filters.search} onChange={e => filter('search', e.target.value)}/>
        <select aria-label="Filter agent" value={filters.agent} onChange={e => filter('agent', e.target.value)}><option value="">All agents</option>{agents.map(a => <option key={a.id}>{a.id}</option>)}</select>
        <select aria-label="Filter tool" value={filters.tool} onChange={e => filter('tool', e.target.value)}><option value="">All tools</option>{policy?.tools.map((t: any) => <option key={t.name}>{t.name}</option>)}</select>
        <select aria-label="Filter state" value={filters.state} onChange={e => filter('state', e.target.value)}><option value="">All states</option>{['blocked','pending','running','succeeded','failed','denied','expired','unknown','authorized'].map(s => <option key={s}>{s}</option>)}</select>
      </div>
      {executions.length ? rows(executions) : Object.values(filters).some(Boolean) ? <div className="empty"><h3>No matching executions</h3><button onClick={() => { setOffset(0); setFilters({ search: '', agent: '', tool: '', state: '' }); }}>Clear filters</button></div> : <div className="empty"><h3>No executions yet</h3><p>Run a protected tool from Setup or start the flagship demo.</p><button onClick={() => setPage('Setup')}>Connect your first agent</button></div>}<div className="pagination"><button disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - 25))}>Previous</button><span>{total ? offset + 1 : 0}–{Math.min(offset + 25, total)} of {total}</span><button disabled={offset + 25 >= total} onClick={() => setOffset(offset + 25)}>Next</button></div></section></>}
    {page === 'Agents' && <><section className="card"><h2>Create an agent credential</h2><form onSubmit={e => { e.preventDefault(); void action(async () => { const r = await api('/v1/admin/agents', { id: agentName }); setIssued(r.token); setAgentName(''); }); }}><label htmlFor="agent-name">Agent name</label><div className="inline"><input id="agent-name" value={agentName} onChange={e => setAgentName(e.target.value)} required pattern="[A-Za-z][A-Za-z0-9_-]{0,63}" placeholder="support-agent"/><button disabled={busy}>Create agent</button></div></form><p className="hint">Add this name to the permitted agents in your tool configuration before executing tools.</p>{issued && <div role="status"><p>Copy this credential now. Rotating invalidates the previous credential.</p><pre>{issued}</pre><button onClick={() => setIssued('')}>Dismiss credential</button></div>}</section>{agents.map(a => <section className="card" key={a.id}><div className="section-title"><h2>{a.id}</h2>{status(a.locked ? 'blocked' : 'active')}</div><pre>{pretty(a.usage)}</pre><div className="inline"><button disabled={busy} onClick={() => void action(() => api('/v1/admin/agents/' + a.id + '/' + (a.locked ? 'unlock' : 'lock'), {}))}>{a.locked ? 'Resume agent' : 'Pause agent'}</button><button disabled={busy} onClick={() => { if (confirm('Rotate this credential? Existing clients will lose access.')) void action(async () => setIssued((await api('/v1/admin/agents/' + a.id + '/rotate', {})).token)); }}>Rotate credential</button></div><p className="hint">Resuming does not reset quotas or the current rate window.</p></section>)}</>}
    {page === 'Policies' && <><section className="card"><h2>Test a policy decision</h2><p className="muted">Evaluate against current state without consuming quota. For SDK checks add <code>"mode": "guard", "usage": {"{"}"tokens": 5001, "costUsd": 0{"}"}</code> to the request.</p><label htmlFor="policy-sample">Sample request (JSON)</label><textarea id="policy-sample" rows={8} value={sample} onChange={e => setSample(e.target.value)}/><button disabled={busy} onClick={() => void action(async () => setTestResult(pretty(await api('/v1/admin/policies/test', JSON.parse(sample)))))}>Evaluate policy</button>{testResult && <pre role="status">{testResult}</pre>}</section>{policy?.tools.map((t: any) => <section className="card" key={t.name}><div className="section-title"><h2>{t.name}</h2>{status(t.denied ? 'blocked' : t.approval ? 'pending' : 'active')}</div><p>{t.callsPerMinute} calls/minute · {t.quota} lifetime calls per agent</p><p className="muted">Permitted agents: {t.agents.join(', ')}</p><details><summary>View configuration</summary><pre>{pretty(t)}</pre></details></section>)}</>}
    {page === 'Approvals' && <>{!pending.length && <section className="card empty"><h2>Nothing waiting for approval</h2><p>Requests requiring review will appear here before anything executes.</p></section>}{pending.map(e => <section className="card" key={e.id}><div className="section-title"><h2>{e.tool}</h2>{status(e.state)}</div><p>{e.agent} · expires {new Date(e.expires).toLocaleTimeString()}</p><ApprovalSummary tool={policy?.tools.find((tool: any) => tool.name === e.tool)} args={e.arguments} demo={policy?.interactiveDemo} current={e.policy === policy?.policyVersion}/>
      <pre>{pretty(e.arguments)}</pre><p className="hint">{e.mode === 'guard' ? 'This approval authorizes a local SDK function. WorkerZero does not execute it.' : 'Approval applies only to these arguments. Current locks and policy are checked again.'}</p><div className="inline"><button className="primary" disabled={busy || !connected} onClick={() => void action(() => api('/v1/admin/approvals/' + e.id + '/approve', {}))}>{e.mode === 'guard' ? 'Authorize local function' : 'Approve execution'}</button><button disabled={busy || !connected} onClick={() => void action(() => api('/v1/admin/approvals/' + e.id + '/deny', {}))}>Deny</button><button onClick={() => setSelected(e)}>Details</button></div></section>)}</>}
    {page === 'Setup' && <ConnectPage busy={busy} runTicketRead={async token => { let result = ''; await action(async () => { result = pretty(await api('/v1/executions', { tool: 'read_ticket', arguments: { ticketId: 'T-101' } }, token, { 'Idempotency-Key': crypto.randomUUID() })); }); return result; }}/>}
    {page === 'Settings' && <section className="card"><h2>Gateway configuration</h2><dl><dt>Policy version</dt><dd>{policy?.policyVersion}</dd><dt>Payload and audit retention</dt><dd>{policy?.retentionDays} days</dd><dt>Database</dt><dd>SQLite · single gateway process</dd></dl><p>Edit <code>config/tools.json</code> and restart to apply tool destinations, permissions, limits, and retention. Invalid configurations prevent startup. Existing pending approvals are rejected if the policy changes.</p><p>Credentials for upstream services belong in environment variables, never in tool arguments. Agent credentials are managed in Agents.</p><p className="muted">Idempotency tombstones and usage counters are retained. Audit records are operational evidence, not immutable or compliance-certified logs.</p><button onClick={() => void action(async () => { let after = 0; const events: unknown[] = []; while (true) { const r = await api('/v1/admin/audit?after=' + after); events.push(...r.items); if (r.items.length < 100) break; after = r.next; } const url = URL.createObjectURL(new Blob([pretty(events)], { type: 'application/json' })); const a = document.createElement('a'); a.href = url; a.download = 'workerzero-audit.json'; a.click(); URL.revokeObjectURL(url); })}>Export audit events</button></section>}
    </>}
    {selected && <ExecutionHistory id={selected.id} updated={selected.updated} api={api}/>}
    {!selected && page === 'Policies' && policy && <PolicyEditor key={policy.policyVersion} config={{version: policy.version, retentionDays: policy.retentionDays, tools: policy.tools}} api={api}/>}
    <footer>WorkerZero · Local execution control · Review unknown outcomes before retrying</footer>
  </main></div>;
}
