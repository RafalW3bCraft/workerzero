# WorkerZero SDK

Install the SDK tarball built by `npm run pack:sdk` in the repository.

```ts
import { WorkerZero } from 'workerzero-sdk';
const wz = new WorkerZero('http://127.0.0.1:3000', process.env.WZ_AGENT_TOKEN!);
console.log(await wz.execute('read_ticket', { ticketId: 'T-101' }));
```

Import `guardTool` for local functions. Gateway-owned execution enforces policy when agents cannot access the protected service directly. See [WorkerZero](https://github.com/yashraj-cloud/workerzero).
