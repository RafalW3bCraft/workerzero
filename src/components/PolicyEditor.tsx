import { useState } from 'react';
import type { Config, Tool } from '../../gateway/config.js';

type Preview = {
  changes: { tool: string; field: string; before: unknown; after: unknown }[];
  examined: number; newlyBlocked: number; unavailable: number; truncated: boolean;
  changed: { id: string; agent: string; tool: string; original: { reason: string }; evaluation: { reason: string } }[];
};

export default function PolicyEditor({ config, api }: { config: Config; api: (path: string, body?: unknown) => Promise<any> }) {
  const [draft, setDraft] = useState<Config>(() => structuredClone(config));
  const [name, setName] = useState(config.tools[0].name);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const tool = draft.tools.find(t => t.name === name)!;
  function update(change: Partial<Tool>) {
    setPreview(null);
    setDraft(value => ({ ...value, tools: value.tools.map(t => t.name === name ? { ...t, ...change } : t) }));
    setMessage('');
  }
  async function compare() {
    setBusy(true); setMessage(''); setPreview(null);
    try { setPreview(await api('/v1/admin/policies/diff', draft)); }
    catch (error) { setMessage((error as Error).message); }
    finally { setBusy(false); }
  }
  async function download() {
    setBusy(true); setMessage('');
    try {
      await api('/v1/admin/policies/validate', draft);
      const url = URL.createObjectURL(new Blob([JSON.stringify(draft, null, 2)], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url; link.download = 'tools.json'; link.click();
      URL.revokeObjectURL(url);
      setMessage('Validated draft downloaded. Replace your operator configuration and restart when ready.');
    } catch (error) { setMessage((error as Error).message); }
    finally { setBusy(false); }
  }
  return <section className="card">
    <h2>Policy editor</h2>
    <fieldset disabled={busy}>
    <p className="muted">Edit a draft for registered tools. Download validated JSON and apply it through your operator configuration.</p>
    <label htmlFor="draft-tool">Tool</label>
    <select id="draft-tool" value={name} onChange={e => setName(e.target.value)}>{draft.tools.map(t => <option key={t.name}>{t.name}</option>)}</select>
    <div className="policy-controls">
      <label>Calls per minute<input type="number" min="1" value={tool.callsPerMinute || ''} onChange={e => update({ callsPerMinute: Number(e.target.value) })}/></label>
      <label>Lifetime call quota<input type="number" min="1" value={tool.quota || ''} onChange={e => update({ quota: Number(e.target.value) })}/></label>
      <label><input type="checkbox" checked={!!tool.denied} onChange={e => update({ denied: e.target.checked })}/> Deny all calls</label>
      <label><input type="checkbox" checked={!!tool.approval} onChange={e => update({ approval: e.target.checked })}/> Require approval</label>
      <label>Permitted agents (comma separated)<input value={tool.agents.join(',')} onChange={e => update({ agents: e.target.value.split(',').map(agent => agent.trim()) })}/></label>
    </div>
    <h3>Redact argument fields</h3>
    {Object.entries(tool.fields).filter(([, field]) => field.type === 'string').map(([field]) => <label className="policy-checkbox" key={field}><input type="checkbox" checked={tool.redact.includes(field)} onChange={e => update({ redact: e.target.checked ? [...tool.redact, field] : tool.redact.filter(f => f !== field) })}/>{field}</label>)}
    <div className="inline"><button className="primary" onClick={() => void compare()}>Compare permissions</button><button onClick={() => void download()}>Validate and download</button><button onClick={() => { setDraft(structuredClone(config)); setName(config.tools[0].name); setMessage(''); setPreview(null); }}>Reset draft</button></div>
    </fieldset>
    {preview && <div className="policy-diff">
      <h3>Permission changes</h3>
      {preview.changes.length === 0 ? <p>No changes to this policy.</p> : <div className="table-wrap"><table>
        <thead><tr><th>Tool</th><th>Setting</th><th>Active</th><th>Proposed</th></tr></thead>
        <tbody>{preview.changes.map(change => <tr key={change.tool + ':' + change.field}>
          <td>{change.tool}</td><td>{change.field}</td><td>{JSON.stringify(change.before)}</td><td>{JSON.stringify(change.after)}</td>
        </tr>)}</tbody>
      </table></div>}
      <h3>Previous 24 hours</h3>
      <p>{preview.newlyBlocked} newly blocked · {preview.changed.length} changed decisions · {preview.unavailable} unavailable</p>
      <p className="hint">Checked {preview.examined} requests{preview.truncated ? ' (latest 500 only)' : ''} independently using the counters and locks recorded at each call. Earlier changes do not affect later counters in this estimate.</p>
      {preview.changed.map(item => <p key={item.id}><code>{item.id.slice(0, 8)} · {item.agent} / {item.tool}</code> · {item.original.reason} → {item.evaluation.reason}</p>)}
    </div>}
    {message && <p role="status">{message}</p>}
  </section>;
}
