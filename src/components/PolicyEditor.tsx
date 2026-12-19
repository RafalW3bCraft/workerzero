import { useState } from 'react';
import type { Config, Tool } from '../../gateway/config.js';

export default function PolicyEditor({ config, api }: { config: Config; api: (path: string, body?: unknown) => Promise<any> }) {
  const [draft, setDraft] = useState<Config>(() => structuredClone(config));
  const [name, setName] = useState(config.tools[0].name);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const tool = draft.tools.find(t => t.name === name)!;
  function update(change: Partial<Tool>) {
    setDraft(value => ({ ...value, tools: value.tools.map(t => t.name === name ? { ...t, ...change } : t) }));
    setMessage('');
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
    <p className="muted">Edit a draft for registered tools. Download validated JSON and apply it through your operator configuration.</p>
    <label htmlFor="draft-tool">Tool</label>
    <select id="draft-tool" value={name} onChange={e => setName(e.target.value)}>{draft.tools.map(t => <option key={t.name}>{t.name}</option>)}</select>
    <div className="policy-controls">
      <label>Calls per minute<input type="number" min="1" value={tool.callsPerMinute || ''} onChange={e => update({ callsPerMinute: Number(e.target.value) })}/></label>
      <label>Lifetime call quota<input type="number" min="1" value={tool.quota || ''} onChange={e => update({ quota: Number(e.target.value) })}/></label>
      <label><input type="checkbox" checked={!!tool.denied} onChange={e => update({ denied: e.target.checked })}/> Deny all calls</label>
      <label><input type="checkbox" checked={!!tool.approval} onChange={e => update({ approval: e.target.checked })}/> Require approval</label>
      <label>Permitted agents (comma separated)<input value={tool.agents.join(',')} onChange={e => update({ agents: e.target.value.split(',') })}/></label>
    </div>
    <h3>Redact argument fields</h3>
    {Object.entries(tool.fields).filter(([, field]) => field.type === 'string').map(([field]) => <label className="policy-checkbox" key={field}><input type="checkbox" checked={tool.redact.includes(field)} onChange={e => update({ redact: e.target.checked ? [...tool.redact, field] : tool.redact.filter(f => f !== field) })}/>{field}</label>)}
    <div className="inline"><button disabled={busy} onClick={() => void download()}>Validate and download</button><button onClick={() => { setDraft(structuredClone(config)); setName(config.tools[0].name); setMessage(''); }}>Reset draft</button></div>
    {message && <p role="status">{message}</p>}
  </section>;
}
