# Policy templates

Copy individual tool objects into your registry. Review permissions, limits and the destination before applying the file. The GitHub connector can merge a real pull request after approval. The Stripe connector accepts test credentials only.

- `finance.json` — read transactions, require human approval for refunds, and deny bulk payouts.
- `database.json` — read metadata and deny database deletion.
- `github.json` — require a human to review the exact pull request and head SHA before a squash merge.
- `stripe.json` — require approval before a test-mode refund.

See the [runnable connector guide](../../docs/CONNECTORS.md).

Contribute a template with a narrowly scoped operation, strict argument fields, appropriate approval rules and documented prerequisites. Never include real credentials or customer data.
