import { useState } from 'react';

type Props = {
  busy: boolean;
  runTicketRead: (token: string) => Promise<string>;
};

export default function ConnectPage({ busy, runTicketRead }: Props) {
  const [token, setToken] = useState('');
  const [result, setResult] = useState('');
  return <>
    <section className="card">
      <h2>1. Start the protected demo</h2>
      <pre>docker compose up --build</pre>
      <p className="muted">This starts the gateway and a sample support-ticket service. No model API key is needed.</p>
    </section>
    <section className="card">
      <h2>2. Run your first protected tool</h2>
      <label htmlFor="demo-token">Demo-agent token</label>
      <input id="demo-token" type="password" value={token} onChange={event => setToken(event.target.value)} autoComplete="off"/>
      <p className="hint">Use agentToken from data/credentials.json. Administrator credentials cannot execute tools.</p>
      <button disabled={busy || !token} onClick={() => void runTicketRead(token).then(setResult, () => {})}>Run protected ticket read</button>
      {result && <pre role="status">{result}</pre>}
    </section>
    <section className="card">
      <h2>3. Try the complete scenario</h2>
      <pre>docker compose run --rm agent</pre>
      <p className="muted">Watch a read succeed, an export get blocked, a report wait for approval, and repeated calls lock the agent.</p>
    </section>
  </>;
}
