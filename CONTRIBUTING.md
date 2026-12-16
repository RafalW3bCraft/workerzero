# Contributing

Start with `npm ci`, `npm test`, `npm run lint`, and `npm run build`.
Use Node 22. Run `docker compose up --build` for the demo, or `npm run setup`, `npm run build`, and `npm run demo` locally.

For Python SDK changes, run `python -m unittest discover -s tests -p test_python_guard.py`.
For console changes, install Chromium with `npx playwright install chromium` and run `npm run test:browser`.

For behavior changes, add a test proving the externally visible result. Enforcement tests must assert whether the upstream was contacted. Do not weaken assertions to make a build pass.

Keep pull requests focused. Describe the problem, new behavior, and validation. Never commit credentials, databases, or private agent inputs. Disclose AI assistance where it materially contributed; maintainers remain responsible for reviewing the code.

Fork the repo, branch from the current development branch, and push your branch to your fork. In GitHub, open **Pull requests → New pull request**, select your fork and branch under **compare across forks**, and link the issue if there is one. Include a small reproduction and the checks you ran.

Suggested starter contributions:
- Add a reproducible example using the Python client.
- Improve keyboard navigation with a browser regression test.
- Add a policy fixture demonstrating a real tool integration.

Discuss protocol additions and changes to enforcement semantics before implementing them. This preview intentionally supports fixed HTTP POST tools and flat primitive arguments.
