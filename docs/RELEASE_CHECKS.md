# Preview release checks

Run these checks on the commit intended for release.

| Gate | Command |
| --- | --- |
| Reproducible dependencies | `npm ci` |
| Dependency advisories | `npm audit --audit-level=moderate` |
| Types, backend and build | `npm run lint`, `npm test`, `npm run build` |
| Browser smoke tests | `npx playwright install chromium`, then `npm run test:browser` |
| Python SDK | `python -m unittest discover -s tests -p test_python_guard.py` |
| SDK distribution | `npm run pack:sdk`, `python -m pip wheel ./sdk/python --no-deps --wheel-dir .` |
| Compiled interactive demo | `node --test tests/cli-package.test.mjs` after building |
| CLI distribution | `npm pack` after building, then install the tarball and run the same CLI test with `WZ_CLI_PATH` pointing to the installed CLI |
| Local benchmark | `npm run benchmark` |
| Container startup | `docker compose up -d --build --wait gateway` |
| Agent network boundary | `docker compose run --rm agent node --import tsx scripts/container.ts boundary` |

The browser suite tests approvals, denied and rate-limited requests, authentication, and reconnection. The Docker boundary test must show that the agent can execute a registered tool through the gateway while direct access to the upstream service fails.

Wait for every gate to pass before tagging or publishing the preview. A standalone frontend with sample data demonstrates the UI and does not count as a live gateway or isolation test.
