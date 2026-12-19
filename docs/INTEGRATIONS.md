# Integrate WorkerZero

Start the Docker demo or local gateway first. Save an agent token in the environment and configure the tool and its allowed agent in the gateway registry. The gateway owns upstream credentials.

## Installable SDKs

```sh
pip install https://github.com/yashraj-cloud/workerzero/releases/download/v1.0.0-alpha.2/workerzero_sdk-1.0.0a2-py3-none-any.whl
npm install https://github.com/yashraj-cloud/workerzero/releases/download/v1.0.0-alpha.2/workerzero-sdk-1.0.0-alpha.2.tgz
```

To build from source instead:

```sh
pip install ./sdk/python
npm run pack:sdk
```

From your agent's JavaScript project, run `npm install /absolute/path/to/workerzero-sdk-1.0.0-alpha.2.tgz`.

```python
import os
from workerzero import WorkerZero
wz = WorkerZero("http://127.0.0.1:3000", os.environ["WZ_AGENT_TOKEN"])
result = wz.execute("read_ticket", {"ticketId": "T-101"})
```

```ts
import { WorkerZero } from 'workerzero-sdk';
const wz = new WorkerZero('http://127.0.0.1:3000', process.env.WZ_AGENT_TOKEN!);
const result = await wz.execute('read_ticket', { ticketId: 'T-101' });
```

Check the returned state. For pending operations retain the execution ID and call `get` or `wait`. Reuse the same idempotency key for transport recovery of the same operation.

## MCP over stdio

Configure your local MCP host to launch WorkerZero with the agent credential. For example, use this host configuration after installing the CLI tarball built with `npm pack`:

```json
{
  "mcpServers": {
    "workerzero": {
      "command": "workerzero",
      "args": ["mcp"],
      "env": {
        "WZ_URL": "http://127.0.0.1:3000",
        "WZ_AGENT_TOKEN": "YOUR_AGENT_TOKEN"
      }
    }
  }
}
```

From the checkout use an absolute path to Node and arguments `["/absolute/path/to/workerzero/dist/cli.js", "mcp"]` after `npm run build`. Keep the host configuration private.

The bridge lists tools permitted to the credential and dispatches every call through the gateway. Calls return an execution object. Pending or running executions can be inspected with `workerzero_execution_status` using their ID. Keep that tool name reserved for the bridge. Blocked, expired, failed, denied and unknown outcomes are errors. An MCP transport interruption can leave an outcome uncertain. Inspect the dashboard before making another call. This is a local MCP server for registered HTTP operations. It does not proxy arbitrary remote MCP servers.

## Framework tools

Install the Python SDK above and your chosen framework. These examples expose the same registered support-ticket operation, with no model call required to test the underlying function.

```python
import json
import os
from workerzero import WorkerZero

wz = WorkerZero("http://127.0.0.1:3000", os.environ["WZ_AGENT_TOKEN"])

def read_ticket(ticket_id: str) -> str:
    """Read a support ticket through WorkerZero."""
    return json.dumps(wz.execute("read_ticket", {"ticketId": ticket_id}))
```

LangChain: `from langchain.tools import tool; protected_read = tool(read_ticket)`.

CrewAI: `from crewai.tools import tool; protected_read = tool("Read ticket")(read_ticket)`.

OpenAI Agents SDK: `from agents import function_tool; protected_read = function_tool(read_ticket)`.

Register only the protected function as an agent tool. The function returns the execution state and ID for review when approval is pending. For a production async agent, use a thread or async HTTP client to avoid blocking the event loop.

Framework reference: [LangChain tools](https://docs.langchain.com/oss/python/langchain/tools), [CrewAI custom tools](https://docs.crewai.com/v1.15.51/en/learn/create-custom-tools), [OpenAI Agents SDK tools](https://openai.github.io/openai-agents-python/tools/), [MCP TypeScript SDK](https://ts.sdk.modelcontextprotocol.io/server).
