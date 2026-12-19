export type ApprovalNotice = { id: string; tool: string; agent: string };

/** Best-effort notifications with no arguments, results, credentials, or approval links. */
export function approvalNotifier(destination: string | undefined, send = fetch) {
  if (!destination) return undefined;
  const url = new URL(destination);
  const slack = url.hostname === 'hooks.slack.com' && url.pathname.startsWith('/services/');
  const discord = url.hostname === 'discord.com' && url.pathname.startsWith('/api/webhooks/');
  if (url.protocol !== 'https:' || url.port || url.username || url.password || url.search || url.hash || !(slack || discord)) {
    throw Error('Approval webhook must be an HTTPS Slack or Discord incoming webhook');
  }
  return async (notice: ApprovalNotice) => {
    const text = 'WorkerZero approval requested for ' + notice.tool + ' by ' + notice.agent + '. Execution ' + notice.id + '. Review in your WorkerZero dashboard.';
    const response = await send(url, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(slack ? { text } : { content: text, allowed_mentions: { parse: [] } })
    });
    if (!response.ok) throw Error('Approval notification failed');
  };
}
