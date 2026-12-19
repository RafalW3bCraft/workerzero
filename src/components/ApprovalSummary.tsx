import type { Tool } from '../../gateway/config.js';

export default function ApprovalSummary({ tool, args, demo, current }: {
  tool?: Tool; args: Record<string, unknown>; demo: boolean; current: boolean;
}) {
  if (!current || !tool) return <p className="error">Policy changed. Submit a new request for review.</p>;
  if (tool.connector === 'github-merge') {
    const target = tool.url.split('/');
    return <p className="impact">Squash merge {target[4]}/{target[5]} #{target[7]} at the exact commit below.</p>;
  }
  if (tool.connector === 'stripe-test-refund') {
    return <p className="impact">Stripe test refund · {String(args.amount)} minor currency units</p>;
  }
  if (demo && tool.name === 'issue_refund' && typeof args.amount === 'number') {
    return <p className="impact">Simulated refund · {args.amount.toLocaleString('en-US', { style: 'currency', currency: 'USD' })}</p>;
  }
  return null;
}
