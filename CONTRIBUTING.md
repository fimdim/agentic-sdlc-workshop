# Contributing

Thanks for helping improve the Agentic SDLC Workshop. Corrections to lessons, fixes to scripts and reports of steps that no longer match GitHub are all welcome.

## Before you start

- **Bugs and lesson mistakes**: open an issue with the [bug template](.github/ISSUE_TEMPLATE/bug.yml). Say which module and step, and what you saw.
- **Ideas and new labs**: open an issue with the [feature template](.github/ISSUE_TEMPLATE/feature.yml) before writing a large change, so we can agree on the approach.
- **Security issues**: follow [SECURITY.md](SECURITY.md) instead of opening an issue.

## Local setup

You need Node 24 (see `.nvmrc`). There are no npm dependencies to install.

```bash
npm test                               # runs all node:test tests
node scripts/workshop/docs-lint.mjs    # checks lesson format and links
npm start                              # serves the Shipboard site locally
```

If you change an agentic workflow in `solutions/`, install the latest stable gh-aw (`gh extension install github/gh-aw`) and check that the lock files are current:

```bash
npm run solutions:compile -- --check
```

## Pull requests

1. Fork the repository and create a branch from `main`.
2. Keep each pull request focused on one change.
3. Run `npm test` and the docs lint; both must pass.
4. Update the lessons in `docs/` and the canvas guide when a change affects what participants see or do.
5. Describe what changed and how you verified it. If you could not run a live step (for example Copilot cloud agent or a Pages deployment), say so.

## Writing lessons

- Write short, direct steps in plain English. Use the exact names of buttons and menus as GitHub shows them.
- Link to GitHub documentation rather than copying it.
- Use only sample data. Never include real tokens, customer names or production URLs.

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).
