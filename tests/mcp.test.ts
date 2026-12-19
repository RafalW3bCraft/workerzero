import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { startInteractiveDemo } from '../demo/interactive.js';

test('MCP lists permitted tools, enforces blocks, and follows a real approval', async () => {
  const demo = await startInteractiveDemo();
  const client = new Client({name: 'workerzero-test', version: '1.0.0'});
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ['--import', 'tsx', 'scripts/cli.ts', 'mcp'],
    env: { WZ_URL: demo.url, WZ_AGENT_TOKEN: demo.agentToken }
  });
  const invoke = async (name: string, args: Record<string, unknown>) => {
    const response = await client.callTool({ name, arguments: args });
    const content = response.content as { text: string }[];
    return { execution: JSON.parse(content[0].text), error: response.isError };
  };
  try {
    await client.connect(transport);
    const { tools } = await client.listTools();
    assert(tools.some(t => t.name === 'issue_refund'));
    assert(!tools.some(t => t.name === 'delete_database'));
    assert(!JSON.stringify(tools).includes('credentialEnv'));
    const unauthorized = await fetch(demo.url + '/v1/tools');
    assert.equal(unauthorized.status, 401);
    const read = await invoke('read_ticket', {ticketId: 'T-101'});
    assert.equal(read.execution.state, 'succeeded');
    const deletion = await invoke('delete_database', {});
    assert.equal(deletion.execution.state, 'blocked');
    assert.equal(deletion.error, true);
    const refund = await invoke('issue_refund', {amount: 4500, customerEmail: 'secret@example.test'});
    assert.equal(refund.execution.state, 'pending');
    assert(!JSON.stringify(refund).includes('secret@example.test'));
    const response = await fetch(demo.url + '/v1/admin/approvals/' + refund.execution.id + '/approve', {
      method: 'POST', headers: { Authorization: 'Bearer ' + demo.adminToken }
    });
    assert.equal(response.status, 200);
    const approved = await invoke('workerzero_execution_status', {id: refund.execution.id});
    assert.equal(approved.execution.state, 'succeeded');
    for (let i = 0; i < 5; i++) {
      const result = await invoke('read_ticket', {ticketId: 'T-101'});
      assert.equal(result.execution.state, i === 4 ? 'blocked' : 'succeeded');
    }
  } finally {
    await client.close();
    await demo.stop();
  }
});
