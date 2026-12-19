# Configuration and operations

## Tool registration

Use the examples in config/tools.json. The loader validates configuration before opening the listener.

| Field | Meaning |
|---|---|
| version | Configuration format; currently 1 |
| retentionDays | 1–3650 days, applied to audit events and finished payloads |
| name | Unique tool identifier |
| url | Fixed HTTP(S) URL; no credentials, query, or fragment |
| method | POST in this release |
| agents | Explicit allowed agent names |
| fields | Primitive argument schema; required and maxLength supported |
| redact | Declared string fields replaced with [REDACTED] |
| resultFields | Upstream primitive fields permitted in stored results |
| denied | Always block this tool |
| approval | Require administrator approval before dispatch |
| callsPerMinute | Fixed 60-second window per agent/tool |
| quota | Lifetime accepted submissions per agent/tool |
| credentialEnv | Environment variable holding an upstream bearer token |

Transport times out after 10 seconds, rejects redirects, and caps responses at 256 KiB. Requests are capped at 32 KiB. Result strings are capped at 4000 characters.

Changes require restart. Pending requests use a configuration hash and are blocked if it changes. A policy test is read-only: it does not execute, lock, or consume quotas.

## Credentials

Setup creates administrator and demo-agent credentials in data/credentials.json and stores hashes in SQLite. Keep the file private. New credentials created or rotated in the console are displayed once. Rotation invalidates the old credential immediately and does not reset usage or locks.

The setup file is a bootstrap record: after rotating demo-agent its old agentToken value is stale. Pass WZ_AGENT_TOKEN to the demo client instead. Administrator recovery is an operator task requiring access to the data directory; no unauthenticated recovery endpoint exists.

## State and retention

Back up the entire data directory while the gateway is stopped. Do not copy a live SQLite database without its WAL or a SQLite backup operation.

A retention pass runs each minute. It deletes older audit events and clears arguments/results of terminal executions. It retains idempotency tombstones, credential hashes, counters, and policy history. This avoids accidental repeated execution after a cleanup; tombstones grow over time. Large-scale pruning and distributed state are outside this preview.

To repeat the demo, wait for the rate window to reset and resume demo-agent in Agents. A lifetime quota remains in effect. Use a fresh dedicated test data directory for repeatable automated tests.

## Failures

- Installation failure: use Node 22; native SQLite builds may require compiler tools.
- Invalid administrator token: sign out, check your private setup file, and reconnect.
- Readiness failure: check required upstream credential environment variables and the database.
- Upstream unavailable: the operation may be unknown; inspect the upstream before retrying.
- Stale lock: verify the old gateway stopped, then remove only the `.lock` file next to the database named in the startup error.
- Policy change: resubmit under a new idempotency key only after reviewing why the prior pending request was blocked.
- Disconnected console: previously loaded data can be stale; refresh after fixing connectivity.

## Prototype migration

This is a deliberately versioned API migration. Existing unauthenticated audit, agent-control, and approval endpoints are removed. The old database is not imported because it may contain raw secrets. Archive it securely if needed; do not commit it.

Fresh local installs store SQLite in `./workerzero.db`. `DB_PATH` overrides that location. Where `DB_PATH` is unset, existing alpha databases under `WZ_DATA_DIR/workerzero.sqlite` remain in use. Docker's init step copies the legacy volume database to `/app/data/workerzero.db` with SQLite's backup API and retains the original. Stop the old gateway before upgrading the volume.

The original advisory `/intercept` form remains read-only. The SDK form explicitly opts in with `mode: "guard"`, reserves limits, and records approval decisions. The function still runs in the caller. Use `/v1/executions` for WorkerZero-owned HTTP dispatch.

The guard budget is cumulative per agent identity. Unlocking or rotating a token does not reset usage. Token estimates and costs are supplied by the calling app and cannot be treated as verified provider billing. Use a fresh demo identity for repeat runs.
## Decision replay and policy changes

The gateway stores each submission's lock state, call counts, budget totals, usage estimate and schema validation result. It discards blocked arguments. Decision context follows payload retention. Older installations lack that context for previous submissions, so those simulations return `UNAVAILABLE`. A changed schema also makes the simulation unavailable.

Use `POST /v1/admin/policies/test` with `{"agent":"demo-agent","tool":"read_ticket","arguments":{"ticketId":"T-101"},"mode":"guard","usage":{"tokens":5001,"costUsd":0}}` to evaluate an SDK guard request. Gateway mode omits usage estimates.

Under Policies, edit a draft and choose **Compare permissions**. This evaluates up to 500 submissions from the past 24 hours against the proposed policy using each call's original lock state and counters. The calculation treats each request independently. It cannot predict subsequent calls, approvals, provider results or downstream effects.

The flight recorder shows the original submission, a replay using today's policy and historical counters, and a live estimate using current counters. A rate-limited agent may be locked today. No simulation consumes budget or calls an upstream.

## Approval notifications

Set `WZ_APPROVAL_WEBHOOK` in the gateway environment to a Slack incoming webhook URL or Discord webhook URL. Each newly created pending execution sends a best-effort notification with its tool, agent and execution ID. Sensitive arguments and results stay in WorkerZero; approvals still require administrator authentication in the dashboard. Delivery failures are logged without webhook URLs and never authorize execution or trigger retries. Your gateway needs outbound HTTPS access to use this feature. The isolated Docker demo has internal-only networks by default.
