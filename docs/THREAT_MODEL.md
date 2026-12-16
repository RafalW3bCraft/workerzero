# Threat model

## Protected boundary

WorkerZero owns execution of registered HTTP POST tools. Agents authenticate separately from the administrator. The gateway alone holds upstream credentials. The reference Docker deployment gives the agent only the gateway network and its agent-token volume. A permitted tool cannot redirect the gateway to another destination.

The operator, policy configuration, gateway process, host, database, and upstream service are trusted. A compromised host, administrator, or gateway can change policies or data. An agent given host access, Docker access, upstream credentials, or another route to the protected service can bypass the deployment boundary. The native localhost demo does not enforce network isolation.

## Data and execution semantics

The local SDK asks the gateway for a policy decision before running a function in the caller's process. Its trust boundary includes the calling code. It cannot revoke a local call that has already received approval or protect against code that calls the underlying function directly. Reported token and cost estimates are accounting inputs from the caller. They do not establish actual upstream spending.

- Only declared flat string, number, and boolean fields are accepted; nested arguments are unsupported in v1.
- Redaction is field-based and replaces the entire configured string value before persistence or dispatch. It does not detect every possible secret. Operators must mark sensitive fields and avoid allowing secrets inside ordinary free-text fields.
- Operators select permitted primitive result fields. Raw upstream bodies and error bodies are not recorded. A selected field is trusted as appropriate to disclose; do not select fields that can contain credentials.
- Blocked requests store no arguments. Request fingerprints are HMACs, not raw payloads. Credentials in SQLite are hashed.
- Audit events contain state transitions and execution identifiers, not request bodies. Audit logs are mutable operational records, not immutable evidence or certified compliance reports.
- Credentials and SQLite files are not encrypted at rest. Protect the host and data directory. Setup uses private file permissions where the OS supports them; apply appropriate Windows ACLs.
- Each new accepted submission reserves a lifetime call quota and submission rate slot, including requests awaiting approval. Denied/expired/failed requests do not refund reservations. This prevents approval-queue flooding.
- A tripped rate or quota limit locks the agent. Unlocking does not reset limits.
- Approval is bound to stored sanitized arguments and the configuration hash. Expired or policy-changed requests cannot execute. Older approvals also consume the current rate window when dispatched.
- Idempotency keys are unique per agent. Same key with different input returns 409. Keys and fingerprints remain after payload retention expires.
- Execution is marked running before dispatch. A process interruption during dispatch becomes unknown at startup. Network failures, oversized responses, invalid JSON, and upstream errors are uncertain outcomes and are never retried automatically.
- This is not exactly-once delivery across independent systems. The upstream receives an idempotency header but must implement its own deduplication if needed.

## Deployment limits

One gateway process per database. A filesystem lock next to the database prevents accidental duplicate startup. After an unclean shutdown, confirm the old process is stopped before removing the lock file. SQLite counters and reservation changes use immediate transactions.

Bind to loopback by default. If exposing remotely, use TLS and an appropriately secured reverse proxy. No wildcard CORS is enabled. Browser credentials remain in memory; polling requires administrator authentication. Do not embed administrator tokens in URLs.

Trusted tool configuration may intentionally target a private-network service. WorkerZero is not an unrestricted URL proxy. Changing destinations requires operator file access and restart. Host-level DNS and routing are part of the trusted environment.

Call quotas are lifetime counts, not monetary spending limits. The gateway cannot stop already-running requests when an agent is paused. It gates future dispatches.
