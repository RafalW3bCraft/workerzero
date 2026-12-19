import { useEffect, useState } from 'react';

const reasonText: Record<string, string> = {
  POLICY_PASS: 'Policy passed', APPROVAL_REQUIRED: 'Waiting for human approval',
  ADMIN_APPROVED: 'Approved by administrator', ADMIN_DENIED: 'Denied by administrator',
  EXECUTED: 'Tool executed successfully', TOOL_DENIED: 'Tool is restricted by policy',
  RATE_LIMIT_EXCEEDED: 'Repeated calls exceeded the rate limit; agent paused',
  QUOTA_EXCEEDED: 'Call quota exhausted; agent paused', AGENT_LOCKED: 'Agent is paused',
  INVALID_ARGUMENTS: 'Arguments do not match the tool schema',
  APPROVAL_EXPIRED: 'Approval expired', PROCESS_INTERRUPTED: 'Outcome unknown after interruption',
  POLICY_CHANGED: 'Policy changed after submission', BUDGET_EXCEEDED: 'Reported budget exceeded'
};
export const explain = (reason: string) => reasonText[reason] ?? reason.replaceAll('_', ' ').toLowerCase();

type Event = { seq: number; kind: string; created: number };
type Api = (path: string, body?: unknown) => Promise<any>;

export default function ExecutionHistory({ id, updated, api }: { id: string; updated: number; api: Api }) {
  const [events, setEvents] = useState<Event[]>([]);
  const [error, setError] = useState('');
  const [simulation, setSimulation] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    setEvents([]); setError(''); setSimulation(null);
    api('/v1/admin/executions/' + id + '/events').then(data => {
      if (active) setEvents(data);
    }).catch(err => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [id, updated, api]);
  async function replay() {
    setBusy(true); setError('');
    try { setSimulation(await api('/v1/admin/executions/' + id + '/replay', {})); }
    catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }
  return <section className="card">
    <div className="section-title"><h2>Execution timeline</h2><button disabled={busy} onClick={() => void replay()}>Simulate replay</button></div>
    {error && <p role="alert">{error}</p>}
    {events.length ? <ol className="execution-timeline">{events.map(event => {
      const [state, reason] = event.kind.split(':');
      return <li key={event.seq}><time>{new Date(event.created).toLocaleTimeString()}</time>
        <span className={'status ' + state}>{state}</span><span>{explain(reason || state)}</span></li>;
    })}</ol> : <p className="muted">No retained timeline events.</p>}
    <p className="hint">Compare the original submission with today's policy using recorded counters (evaluation) and current counters (live). Missing context or changed schemas appear as unavailable. Replay consumes no quota and sends no requests upstream.</p>
    {simulation !== null && <pre role="status">{JSON.stringify(simulation, null, 2)}</pre>}
  </section>;
}
