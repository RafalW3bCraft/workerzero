# Local benchmark

Run `npm run benchmark` from the checkout. The harness creates an isolated in-memory gateway and mock upstream on ephemeral loopback ports, warms up 10 calls, then measures 100 sequential gateway-owned read operations. Each measured call includes HTTP request processing, policy evaluation, audit and execution records, transport to the mock service, and response parsing.

One local sample, Windows x64 with Node v22.22.2, while other development checks were running:

| Metric | Latency |
| --- | ---: |
| p50 | 10.89 ms |
| p95 | 39.07 ms |
| p99 | 185.39 ms |

Results vary with hardware, concurrent workloads, persistent storage, networks and upstream latency. This sample uses in-memory SQLite and a loopback mock service. Run the harness on your deployment hardware to establish its own baseline.
