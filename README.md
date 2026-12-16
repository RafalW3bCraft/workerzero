# WorkerZero

**Put approvals and limits in front of the tools your AI agents can run.**

[![MIT License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![CI Build Status](https://github.com/yashraj-cloud/WZ-V0.1/actions/workflows/ci.yml/badge.svg?branch=workerzero%2Fv1)](https://github.com/yashraj-cloud/WZ-V0.1/actions/workflows/ci.yml)
[![Node 22](https://img.shields.io/badge/Node-22-339933)](#local-node-setup)

![WorkerZero Dashboard Demo](docs/demo.gif)

*Recording slot: save a 20-second GIF as `docs/demo.gif`. Show a denied export, then approve a pending report and show its result. Crop out credentials.*

## 60-second quickstart

Docker Compose builds the native SQLite module in the image. Once the image is built, start with:

```sh
docker compose up --build
```

In a second terminal, run `docker compose exec gateway cat data/credentials.json`. Open [the local dashboard](http://127.0.0.1:3000) and enter its `adminToken`. Keep the credentials private. Then run:

```sh
docker compose run --rm agent
```

Watch a ticket read succeed, an export get denied, and a report wait for approval. Approve it in the dashboard and watch repeated reads trip the rate limit. No model API key is required. The first image build can take longer than a minute.

Compose binds the dashboard to loopback and stores SQLite at `/app/data/workerzero.db` in the `gateway-data` volume. `docker compose down` preserves it. The demo agent has no direct network route or credentials to the upstream.

### Local Node setup

Use **Node.js 22**, the CI-tested version. Native installation may require a compiler if a SQLite prebuild is unavailable.

```sh
npm ci
npm run setup
npm run build
npm run demo
```

Use the same dashboard with the token in `data/credentials.json`. In another terminal, run `npm run demo:agent`. For a clean local setup, `DB_PATH` defaults to `./workerzero.db`. Existing alpha installs keep using `data/workerzero.sqlite` if present. Set `DB_PATH` before running setup and use that same path when starting the server. Keep the database and credentials together when backing up.

## Two-line Python and TypeScript SDK integration

Set `WZ_AGENT_TOKEN` to an agent credential. Add the agent and matching argument fields to the registered tool in `config/tools.json`. The example assumes a local `read_ticket` function matching the demo's `ticketId` field.

**Python 3.10+** — after importing `os` and `WorkerZero` from `sdk.python.workerzero`:

```python
wz = WorkerZero(token=os.environ["WZ_AGENT_TOKEN"])
read_ticket = wz.guard("read_ticket")(read_ticket)
```

Use `@wz.guard()` directly above a declaration when the Python function name equals the registered tool name. Sync and async functions with named parameters are supported.

**TypeScript** — import the wrapper and use the guarded function with a named-arguments object:

```ts
import { guardTool } from './sdk/js/workerzero.js';
const guardedRead = guardTool('read_ticket', readTicket, { token: process.env.WZ_AGENT_TOKEN! });
```

The wrappers accept clean arguments, substitute sanitized arguments, reject blocked calls, and wait on pending approvals. Python uses `timeout` and `poll_interval` in seconds. TypeScript uses `timeoutMs` and `pollIntervalMs`. Both deny execution when approval is missing or the service fails.

**Choose the execution boundary.** The SDK wraps a function in your own process. Code with direct access to a tool can bypass it. For a protected service, use `/v1/executions`, hold its credentials in WorkerZero, and remove direct access from the agent. That path is the one validated by the Docker isolation test.

## HTTP API

| Route | Purpose |
| --- | --- |
| `POST /v1/executions` | Gateway-owned dispatch with an agent bearer token and an idempotency key |
| `POST /intercept` with `mode: "guard"` | Authorized local-function check, with named arguments and optional usage estimates |
| `GET /approvals/:id/status` | Agent polls its own SDK approval and receives the approved sanitized arguments |
| `POST /approvals/:id/approve` | Admin approves an SDK call. The dashboard can also approve or deny it. |

Guard rules include best-effort redaction for common formats, a 20-call fixed minute window per agent/tool or a lower configured cap, and cumulative limits of 5,000 tokens and $5 from **caller-reported** usage. Configure usage estimates on the SDK to count them. The gateway cannot independently meter spending or stop calls made outside it. Register each tool explicitly and use field-based redaction for sensitive values with unsupported formats.

[OpenAPI for gateway execution](docs/openapi.json) · [Operations](docs/OPERATIONS.md) · [Threat model](docs/THREAT_MODEL.md) · [Release checks](docs/RELEASE_CHECKS.md)

## Contributing

Try the demo and tell us which staging tool you want to protect. Reproduce bugs with sample data and include your OS and Node version. See [CONTRIBUTING.md](CONTRIBUTING.md) for setup, tests, and pull requests.

## License

[MIT License](LICENSE).
