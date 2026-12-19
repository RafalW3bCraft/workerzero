# WorkerZero

**Give your AI agents tools without giving them unlimited power.**

Block dangerous actions, approve sensitive operations, stop runaway loops, and inspect every tool call routed through WorkerZero. Self-hosted, MIT licensed, and no paid API needed for the demo.

[![MIT License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![CI Build Status](https://github.com/yashraj-cloud/workerzero/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/yashraj-cloud/workerzero/actions/workflows/ci.yml)
[![Node 22](https://img.shields.io/badge/Node-22-339933)](#local-node-setup)

![WorkerZero demo showing a blocked export, human approval, and execution timeline](docs/demo.gif)

[View the dashboard screenshot](docs/dashboard.png). This 20-second animation uses captures from the real browser test.

## Interactive demo

With Node.js 22 installed, try the [verified developer preview](https://github.com/yashraj-cloud/workerzero/releases/tag/v1.0.0-alpha.2) in one command:

```sh
npm exec --yes --package=https://github.com/yashraj-cloud/workerzero/releases/download/v1.0.0-alpha.2/workerzero-1.0.0-alpha.2.tgz -- workerzero demo
```

Or clone the repository and run:

```sh
npm ci
npm run demo:interactive
```

The CLI opens the browser and prints a temporary administrator token. Paste it into the console, inspect a blocked database deletion, then approve or deny a simulated $4,500 refund. Watch repeated calls pause the agent. All upstream actions are mocked and the isolated in-memory database disappears on exit. The first install and build time varies.

From a built CLI package, run `workerzero demo` (or `workerzero demo --no-open`). Use the Docker walkthrough below to test the protected network boundary.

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

Install the dependency-free SDKs from the [release](https://github.com/yashraj-cloud/workerzero/releases/tag/v1.0.0-alpha.2):

```sh
pip install https://github.com/yashraj-cloud/workerzero/releases/download/v1.0.0-alpha.2/workerzero_sdk-1.0.0a2-py3-none-any.whl
npm install https://github.com/yashraj-cloud/workerzero/releases/download/v1.0.0-alpha.2/workerzero-sdk-1.0.0-alpha.2.tgz
```

Both packages expose a gateway-owned execution client. Python also exports `Guard` and TypeScript exports `guardTool`. See [SDK examples and MCP configuration](docs/INTEGRATIONS.md). Public CI builds downloadable package artifacts for each passing commit.

Set `WZ_AGENT_TOKEN` to an agent credential. Add the agent and matching argument fields to the registered tool in `config/tools.json`. The example assumes a local `read_ticket` function matching the demo's `ticketId` field.

**Python 3.10+** — after importing `os` and `Guard` from `workerzero`:

```python
wz = Guard(token=os.environ["WZ_AGENT_TOKEN"])
read_ticket = wz.guard("read_ticket")(read_ticket)
```

Use `@wz.guard()` directly above a declaration when the Python function name equals the registered tool name. Sync and async functions with named parameters are supported.

**TypeScript** — import the wrapper and use the guarded function with a named-arguments object:

```ts
import { guardTool } from 'workerzero-sdk';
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

## Agent flight recorder

Open any Activity execution to inspect its decision timeline, sanitized arguments and permitted result. Simulate replay against current policies without sending an upstream request. Group repeated calls, pause all agents, switch themes, and validate a draft policy file from Policies. Review the [policy templates](config/templates) for finance and database workflows. Enable optional Slack or Discord approval notifications using [Operations](docs/OPERATIONS.md).

Run `npm run benchmark` to measure local gateway request latency against the mock service. See [measured sample results](docs/BENCHMARK.md).

## Contributing

Try the demo and tell us which staging tool you want to protect. Reproduce bugs with sample data and include your OS and Node version. See [CONTRIBUTING.md](CONTRIBUTING.md) for setup, tests, and pull requests.

## License

[MIT License](LICENSE).
