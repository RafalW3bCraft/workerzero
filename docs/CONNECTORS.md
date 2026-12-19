# Run a protected integration

The tests in `tests/connectors.test.ts` intercept provider calls locally. Run them with `node --import tsx --test tests/connectors.test.ts`. They verify the request method, reviewed SHA, destination, authentication, refusal of live Stripe keys, and changed-head response.

## GitHub pull requests

1. Use a disposable repository with squash merges enabled. Copy `config/templates/github.json` to a private configuration file. Set the URL to one repository and PR number. Leave the required approval and SHA field enabled. Give the gateway a repository-scoped credential with Contents write access using `WZ_GITHUB_TOKEN`. Keep it out of the agent environment.
2. In the gateway environment set `WZ_CONFIG` to that configuration file. Run `npm ci`, `npm run setup`, `npm run build`, `npm run build:sdk`, then `npm start`. Open the local dashboard with the administrator token. Create the `release-agent` credential under Agents.
3. In a separate agent environment set only `WZ_AGENT_TOKEN` and, if needed, `WZ_URL`. Run `node examples/request.mjs github <40-character-head-sha>` using the actual PR head commit. The request will wait for the reviewer.
4. Review the exact target and commit in Approvals. Approving requests a real squash merge. Denying leaves the PR open. If the PR head changes, inspect the new commit and submit a fresh request. Inspect GitHub directly if the outcome is unknown.

The agent cannot set the destination or choose a merge strategy. Changing the registered PR requires a gateway restart and invalidates outstanding approvals. The gateway passes the reviewed head SHA to [GitHub's merge endpoint](https://docs.github.com/en/rest/pulls/pulls#merge-a-pull-request).

## Stripe test-mode refunds

Use the same setup with `config/templates/stripe.json`, `WZ_STRIPE_TEST_KEY`, and an agent named `finance-agent`. Create a test payment in Stripe, then use `node examples/request.mjs stripe pi_YourTestPayment 450000` to request a refund in minor currency units. Check the currency and refundable balance before approval. Inspect the returned provider status for settlement. See [Stripe refunds](https://docs.stripe.com/api/refunds/create).

## PostgreSQL

Install `psql` and point your local PostgreSQL client settings at a sandbox database. Run `node --import tsx examples/postgres.ts`. An isolated adapter reads the column names of `pg_catalog.pg_tables` using a fixed read-only query. The test verifies that the database deletion request is blocked before dispatch. CI runs this example against a local PostgreSQL instance.

## Mock Gmail, simulated refunds and MCP

Run `npm run demo:interactive`. The agent attempts a bulk email to 10,000 simulated recipients and a database deletion, then requests a simulated $4,500 refund. The local mock uses no email or payment account. After the loop stops, choose **Restart demo** to clear this temporary history and repeat the scenario.

For a real MCP host, follow the [stdio configuration](INTEGRATIONS.md). Exercise the client and server locally with `node --import tsx --test tests/mcp.test.ts`.
