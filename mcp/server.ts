import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { WorkerZero } from '../sdk/typescript.js';

export function createMcpServer(url: string, token: string) {
  const gateway = new WorkerZero(url, token);
  const server = new Server({ name: 'workerzero', version: '1.0.0-alpha.3' }, { capabilities: { tools: {} } });
  const statusName = 'workerzero_execution_status';
  const result = (execution: Awaited<ReturnType<WorkerZero['get']>>) => ({
    content: [{ type: 'text' as const, text: JSON.stringify(execution) }],
    isError: !['succeeded', 'pending', 'running'].includes(execution.state)
  });
  server.setRequestHandler(ListToolsRequestSchema, async () => {
    const tools = (await gateway.tools()).filter(t => t.name !== statusName);
    return { tools: [...tools, {
      name: statusName, description: 'Inspect an existing execution. Wait for a human to approve pending requests; do not submit them again.',
      inputSchema: { type: 'object' as const, properties: { id: { type: 'string' } }, required: ['id'], additionalProperties: false }
    }] };
  });
  server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
    try {
      if (params.name === statusName) {
        if (typeof params.arguments?.id !== 'string') throw Error('Expected execution ID');
        return result(await gateway.get(params.arguments.id));
      }
      return result(await gateway.execute(params.name, params.arguments ?? {}));
    } catch (error) {
      return { isError: true, content: [{ type: 'text', text: (error as Error).message }] };
    }
  });
  return server;
}

export async function runMcp() {
  const token = process.env.WZ_AGENT_TOKEN;
  if (!token) throw Error('Set WZ_AGENT_TOKEN to an agent credential.');
  await createMcpServer(process.env.WZ_URL || 'http://127.0.0.1:3000', token).connect(new StdioServerTransport());
}
