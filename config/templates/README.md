# Policy templates

Copy individual tool objects from these examples into the `tools` array of your own configuration. Replace the destination, agent name, and credential environment variable with your actual deployment values. The sample endpoints are intentionally local and do not perform real refunds or deletion.

- `finance.json` — read transactions, require human approval for refunds, and deny bulk payouts.
- `database.json` — read metadata and deny database deletion.

Contribute a template with a narrowly scoped operation, strict argument fields, appropriate approval rules and documented prerequisites. Never include real credentials or customer data.
