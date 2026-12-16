export class WorkerZeroBlockedError extends Error {
  constructor(public readonly reason: string) {
    super('WorkerZero blocked this call: ' + reason);
    this.name = 'WorkerZeroBlockedError';
  }
}

type Options = {
  token: string;
  baseUrl?: string;
  timeoutMs?: number;
  pollIntervalMs?: number;
  usage?: () => { tokens?: number; costUsd?: number };
};

function argumentsFrom(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new WorkerZeroBlockedError('INVALID_SANITIZED_ARGUMENTS');
  }
  return value as Record<string, unknown>;
}

/** Wrap a local function accepting one named-arguments object. The gateway never executes fn. */
export function guardTool<T extends object, R>(toolName: string, fn: (args: T) => R, options: Options) {
  const base = (options.baseUrl ?? 'http://127.0.0.1:3000').replace(/\/+$/, '');
  const timeout = options.timeoutMs ?? 300_000;
  const poll = options.pollIntervalMs ?? 1_000;
  if (!Number.isFinite(timeout) || timeout <= 0 || !Number.isFinite(poll) || poll <= 0) throw new RangeError('Expected positive finite timeouts');

  return async (args: T): Promise<Awaited<R>> => {
    const deadline = Date.now() + timeout;
    const request = async (route: string, body?: object): Promise<Record<string, unknown>> => {
      const remaining = deadline - Date.now();
      if (remaining <= 0) throw new WorkerZeroBlockedError('APPROVAL_TIMEOUT');
      let response: Response;
      try {
        response = await fetch(base + route, {
          method: body ? 'POST' : 'GET', redirect: 'error',
          headers: { Authorization: 'Bearer ' + options.token, 'Content-Type': 'application/json' },
          body: body ? JSON.stringify(body) : undefined,
          signal: AbortSignal.timeout(Math.min(remaining, 15_000))
        });
      } catch {
        throw new WorkerZeroBlockedError(Date.now() >= deadline ? 'APPROVAL_TIMEOUT' : 'GATEWAY_UNAVAILABLE');
      }
      if (!response.ok) throw new WorkerZeroBlockedError('HTTP_' + response.status);
      return argumentsFrom(await response.json());
    };
    const d = await request('/intercept', { mode: 'guard', toolName, toolArgs: args, usage: options.usage?.() });
    if (d.decision === 'ALLOW') return await fn(args);
    if (d.decision === 'REDACT') return await fn(argumentsFrom(d.sanitizedArgs) as T);
    if (d.decision !== 'PENDING' || typeof d.approvalId !== 'string') {
      throw new WorkerZeroBlockedError(String(d.reason ?? 'INVALID_DECISION'));
    }
    const route = '/approvals/' + encodeURIComponent(d.approvalId) + '/status';
    while (true) {
      const status = await request(route);
      if (status.status === 'approved') return await fn(argumentsFrom(status.sanitizedArgs) as T);
      if (status.status !== 'pending') throw new WorkerZeroBlockedError(String(status.reason ?? 'APPROVAL_REJECTED'));
      await new Promise(resolve => setTimeout(resolve, Math.max(0, Math.min(poll, deadline - Date.now()))));
    }
  };
}
