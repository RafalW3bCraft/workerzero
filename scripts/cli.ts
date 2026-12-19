#!/usr/bin/env node
const command = process.argv[2];
try {
  if (command === 'demo') {
    const { runInteractiveDemo } = await import('../demo/interactive.js');
    await runInteractiveDemo(!process.argv.includes('--no-open'));
  } else if (command === 'mcp') {
    const { runMcp } = await import('../mcp/server.js');
    await runMcp();
  } else {
    console.log('Usage: workerzero demo [--no-open] | workerzero mcp');
    if (command && command !== '--help' && command !== '-h') process.exitCode = 1;
  }
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
}
