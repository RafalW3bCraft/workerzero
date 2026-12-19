import type { Tool } from './config.js';
import { requestBody } from './connectors.js';

// Only operator-selected primitive result fields are exposed or persisted.
export async function dispatch(tool: Tool, args: unknown, id: string) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json', 'Idempotency-Key': id };
    if (tool.credentialEnv) {
      const secret = process.env[tool.credentialEnv];
      if (!secret) return { state: 'failed', reason: 'UPSTREAM_CREDENTIAL_MISSING' };
      if (tool.connector === 'stripe-test-refund' && !/^(sk|rk)_test_/.test(secret)) {
        return { state: 'failed', reason: 'TEST_CREDENTIAL_REQUIRED' };
      }
      headers.Authorization = `Bearer ${secret}`;
    }
    const body = requestBody(tool, args, headers);
    const response = await fetch(tool.url, { method: tool.method, headers, body, redirect: 'manual', signal: controller.signal });
    if (response.status >= 300 && response.status < 400) { await response.body?.cancel(); return { state: 'unknown', reason: 'UPSTREAM_REDIRECT_REJECTED' }; }
    const reader = response.body?.getReader();
    let size = 0;
    const chunks: Uint8Array[] = [];
    if (reader) while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 256 * 1024) { await reader.cancel(); return { state: 'unknown', reason: 'UPSTREAM_RESPONSE_TOO_LARGE' }; }
      chunks.push(value);
    }
    if (tool.connector === 'github-merge' && response.status === 409) return { state: 'failed', reason: 'GITHUB_HEAD_CHANGED' };
    if (tool.connector === 'github-merge' && response.status === 422) return { state: 'failed', reason: 'GITHUB_MERGE_REJECTED' };
    if (!response.ok) return { state: 'unknown', reason: 'UPSTREAM_ERROR' };
    let data: any;
    try { data = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
    catch { return { state: 'unknown', reason: 'UPSTREAM_INVALID_JSON' }; }
    if (tool.connector === 'github-merge' && data?.merged !== true) return { state: 'unknown', reason: 'MERGE_UNCONFIRMED' };
    const result: Record<string, unknown> = { upstreamStatus: response.status };
    for (const field of tool.resultFields) {
      const v = data?.[field];
      if (typeof v === 'string' && v.length <= 4000 || typeof v === 'boolean' || typeof v === 'number' && Number.isFinite(v)) result[field] = v;
    }
    return { state: 'succeeded', reason: 'EXECUTED', result };
  } catch { return { state: 'unknown', reason: 'UPSTREAM_OUTCOME_UNKNOWN' }; }
  finally { clearTimeout(timer); }
}
