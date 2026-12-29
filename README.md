# Agentic SDLC Workshop

Practice the agentic software development life cycle (SDLC) on **Shipboard**, a small idea board. Start by shipping a change by hand. Then give an agent a bug to analyze, decide when to hand it to Copilot, review the fix and verify what shipped. The goal is to decide which steps your team can delegate and what evidence a person needs before merging.

Use the same exercises with internal teams or external participants. Work in an approved practice repository with sample data, not production issues. Check who can see the Pages site before publishing: a private repository does not necessarily mean a private site.

```text
person writes an issue
  -> an agent analyzes it and marks it ready (or asks for more information)
  -> Copilot cloud agent is assigned and opens a draft pull request
  -> Copilot code review and a person review it
  -> a person merges it
  -> GitHub Actions deploys it to GitHub Pages
```

**Start in the [GitHub Copilot app](https://docs.github.com/en/copilot/concepts/copilot-surfaces/github-copilot-app).** The Agentic SDLC canvas guides you through the workshop beside chat. Try a simulated handoff before configuring GitHub or launching a cloud agent. The same lessons are available in [Markdown](docs/00-introduction.md) if you prefer the terminal.

![Guide tab showing the lesson list, workshop progress, and readiness checks for Module 4](docs/images/1-guide.png)

[See the Doctor, Flow tracker, and Simulate screenshots](#more-canvas-screenshots).

## One path

Everyone follows the same lessons. Each agent runs on the runner that fits its job:

| Agent | Runner | Why | Lessons |
| --- | --- | --- | --- |
| Issue analyst | A Markdown workflow that [GitHub Agentic Workflows](https://github.github.com/gh-aw/) (gh-aw) compiles to a hardened GitHub Actions workflow | It reads issue text that anyone with access can write. The compiled workflow has read-only permissions, an allow-list of outputs and threat detection, and you can read all of it in your repository | [Module 1](docs/module-1-analyse/analyse.md), [Module 2](docs/module-2-assign/assign.md) |
| Weekly factory report | A shared [Copilot automation](https://docs.github.com/en/copilot/concepts/agent-capabilities/agent-powered-workflows-and-operations/about-automations) on a weekly schedule | It runs as Copilot, uses Copilot Fusion and needs no workflow file. The scripts keep it as code | [Module 5](docs/module-5-operate/operate.md) |

The analyst never assigns anyone. It labels the issue `agent:ready` (or asks for more information), and a person reads the analysis and assigns Copilot. Review, merge and deploy follow in Modules 3 and 4.

## Quick start

1. On GitHub, select **Use this template** and create your own practice repository. Leave **Include all branches** off. See [plans and availability](#plans-and-availability) before choosing public or private.
2. Clone your copy. Add the local checkout as a project in the GitHub Copilot app, open a session for it, and ask **"Open the Agentic SDLC canvas"**. You don't need to install the extension separately.
3. Select **Try the simulation**. In **Success**, step until assignment waits for a person. Then try **Needs info**. The simulation itself doesn't use `gh`, contact GitHub, or launch a cloud agent.
4. Select **Go to next lesson step** from Simulate or **Resume workshop** in Guide. When you reach [Module 0.1](docs/module-0-foundation/01-setup.md), set up the tools below for the live labs and run the tests. There are no npm dependencies to install.

Without the app, clone your copy and start at the [introduction](docs/00-introduction.md). Use only your copy for repository setup, sample issues, Pages, and paid Copilot exercises. Use sample data, check the Pages audience, and set an AI credit budget before starting the live exercises.

## What you need for the live labs

- A GitHub account with a Copilot plan that includes Copilot cloud agent and Copilot code review. Your organization may need to enable them.
- Node 24. The version is in `.nvmrc`.
- The [GitHub CLI](https://cli.github.com/) (`gh`), signed in with `gh auth login`.
- The latest stable gh-aw extension: `gh extension install github/gh-aw`. [Module 1](docs/module-1-analyse/analyse.md) uses `GITHUB_TOKEN` for analysis by default. If Copilot requests are unavailable with that token, use the fine-grained personal access token (PAT) fallback where permitted. Assignment needs no secret: in [Module 2](docs/module-2-assign/assign.md) a person assigns Copilot.
- For Module 5: a Copilot plan and an organization policy that allow Copilot Automations.

## Shipboard

Shipboard is a static idea board with Idea, Doing and Shipped columns. It is plain JavaScript in `site/`, tested with `node:test`, and published from `site/` to GitHub Pages. The page footer shows the deployed version, so you can see a deployment arrive.

## Repository layout

```text
site/                      the Shipboard app: board.js (rules), app.js (page), index.html, style.css
tests/                     node:test tests for the app, the flow tracker and the deploy checks
docs/                      the lessons, the cheat sheet and the facilitator guide
solutions/                 each lab's finished files, to catch up (see solutions/README.md)
scripts/workshop/          setup, labels, seed, reset, doctor, flow tracker, solution copier, docs lint
scripts/automations/       Module 5: create, export and import the weekly report automation
workshop/                  seed issues for the labs
.github/workflows/         CI and the deploy workflow
.github/extensions/agentic-sdlc-canvas/   the optional Copilot canvas for this workshop
```

## Use the workshop canvas in the GitHub Copilot app

The [included extension](.github/extensions/agentic-sdlc-canvas/README.md) opens the workshop beside chat. With your checkout open, ask **"Open the Agentic SDLC canvas"**.

1. **Guide** saves verified steps in this checkout, not in Git. **Resume workshop** opens the first unfinished step. **Ask Copilot about this step** sends read-only help with the current lab context.
2. **Doctor** separates blockers for the next step from later setup and reported plan limits. Read the suggested fix, make the approved change yourself, then select **Run again**. This does not tick Guide steps.
3. **Flow tracker** follows one issue through nine stages. Pin the exercise issue to keep tracking it after reopening the canvas. Follow the issue, linked PR, checks, and Actions run; use the app shortcuts where supported or the GitHub links. Doctor and Flow tracker read GitHub with your signed-in GitHub CLI account without changing the repository.
4. **Simulate** works without a GitHub issue. Choose **Success** and press **Step** until assignment waits for a person. Then try **Needs info**. Simulation never contacts GitHub or completes lessons.

The workshop uses [Copilot Fusion](https://docs.github.com/en/copilot/concepts/models/copilot-fusion) wherever a model can be chosen: in chat, when you assign Copilot to an issue, and in the weekly report automation (`"model": "auto"`). Agentic workflows cannot use Fusion, so the issue-analyst workflow uses gh-aw model routing (`model: router`). [Step 4 of the introduction](docs/00-introduction.md#step-4-understand-the-cost-and-the-guardrails) lists each place. If Fusion is in the app's model picker, also try the [step-help exercise](docs/00-introduction.md#step-5-meet-the-tools).

GitHub documents canvases for the GitHub Copilot app. Every lesson works from the docs and the terminal without the canvas.

### More canvas screenshots

Expand a preview below or open the image directly: [Doctor](docs/images/2-doctor.png), [Flow tracker](docs/images/3-flow_tracker.png), [Simulate](docs/images/4-simulate.png).

<details>
<summary>Preview Doctor</summary>

**Doctor** groups read-only checks by status and explains what to do next.

![Doctor tab showing an unavailable Code Quality check and a disabled weekly report automation](docs/images/2-doctor.png)

</details>

<details>
<summary>Preview Flow tracker</summary>

**Flow tracker** shows where a person needs to act. In this example, the deployment failed.

![Flow tracker showing completed issue and pull request stages and a prompt to inspect the failed run](docs/images/3-flow_tracker.png)

</details>

<details>
<summary>Preview Simulate</summary>

**Simulate** replays the workflow without contacting GitHub.

![Simulate tab showing the Success scenario with workflow stages beside the event log](docs/images/4-simulate.png)

</details>

## Useful commands

Preview setup, seed, reset, solutions and automation creation or import by omitting `--apply`. The separate `npm run automations` flags `--remove` and `--labels-only` change GitHub immediately.

| Command | What it does |
| --- | --- |
| `npm start` | Serves `site/` locally and prints the address |
| `npm test` | Runs the tests |
| `npm run setup -- --apply --only labels,pages` | Creates the labels, sets Pages to deploy from GitHub Actions and checks whether Copilot workflows need approval |
| `npm run setup -- --apply --only ruleset` | Creates the branch ruleset in Module 3 (add `--solo` if you work alone) |
| `npm run doctor` | Checks your setup, the issue-analyst workflow and the weekly report automation (read-only) |
| `npm run track` | Shows which of the nine stages one issue has reached (read-only) |
| `npm run seed -- --apply` | Creates the seed issues |
| `npm run reset -- --apply` | Closes the seed issues and Copilot pull requests and deletes `copilot/*` branches |
| `npm run solution -- <lab> --apply` | Copies a lab's finished files (`module-0`, `analyse`, `assign`, `review`, `operate`, `security`) |
| `npm run automations -- --apply` | Module 5: creates the shared weekly report automation |
| `npm run automations:import -- --dir solutions/operate/automations --apply` | Module 5: recreates the automation from a snapshot |
| `gh aw compile --strict` | Modules 1, 2 and 5: compiles the workflow Markdown to a lock file |

## Plans and availability

- **Private repositories on a free personal plan** cannot use branch rulesets or GitHub Pages. Module 3 needs a ruleset and Module 4 needs Pages. Use a paid plan (GitHub Pro, Team or Enterprise Cloud) for a private repository, or make the repository public. A free organization does not lift these limits.
- **Copilot Automations** (Module 5) work in public and private repositories. [Creating Copilot automations](https://docs.github.com/en/copilot/how-tos/use-copilot-agents/cloud-agent/create-automations) still says the repository must be private or internal, but in December 2026 shared automations also worked in a public personal repository. If a public repository shows no **Automations** view in the Copilot app, use a private copy.
- **Module 6** (optional) works best in a public repository. For private repositories, GitHub Code Security and Secret Protection need an organization on GitHub Team or Enterprise (GitHub Pro on a personal account is not enough), and GitHub Code Quality is not available for repositories owned by a personal account. Custom patterns for secret scanning, used by the blocked-push demo, need an organization on GitHub Team or Enterprise with Secret Protection even for a public repository. [Module 6](docs/module-6-security-quality/security-and-quality.md) lists what each plan needs.
- `npm run doctor` tells you which of these limits you have hit.

## Costs and safety

- Copilot cloud agent, Copilot Automations and agentic workflows use AI credits. Set a budget before the workshop and read [docs/00-introduction.md](docs/00-introduction.md).
- The issue-analyst workflow sets `max-ai-credits` and `timeout-minutes`, and Module 2 adds `max-daily-ai-credits`. The scripts set no limits on the weekly report automation, so set its optional AI credit limits in the Automations pane.
- Issue text is untrusted data. The analyst never follows instructions in an issue, and the labs include an issue that tries to make it do so.
- A person who did not start the agent must approve the pull request before it merges. The agent cannot approve or merge its own work.
- Preview `npm run reset` before applying it. It targets open seed issues, open Copilot pull requests and **all** `copilot/*` branches, not just the latest run. It does not undo merges or settings. Use a fresh template copy to start over.

## What has been tested

Tested:

- `npm test` runs on every push and pull request. It covers the app rules, the flow tracker, the doctor, the deploy checks, the lesson format, the docs lint and the automation snapshot.
- The agentic workflow solutions compile in strict mode with the latest stable gh-aw (`npm run solutions:compile -- --check`). The `aw-lint` workflow from Module 5 has run on GitHub.
- The automation scripts were run as dry runs. The automation definitions use only the triggers, fields and tools in `scripts/automations/catalog.json`.
- A shared automation was saved in a public personal repository, and the automations API offered the `issue_opened` trigger there (December 2026).
- The `git` commands in the lessons were run in a linked worktree, including the case where `main` moved while you worked.
- The canvas guide, doctor, flow tracker and simulation were tested. The simulation never calls GitHub.

Not tested yet, so rehearse these on your own copy before you run the workshop:

- A full run of the workshop, from the issue to the deployment, with Copilot cloud agent and Copilot code review. It uses AI credits.
- The live Pages deployment and smoke test. The `Deploy` workflow checks repository settings first and skips deployment on the source template or on a copy without Pages enabled.
- `npm run setup -- --apply --only ruleset --solo` adds the repository admin role as a bypass actor. Check that the bypass appears in your ruleset.
- Whether the automations API returns a prompt exactly as it was saved. `npm run automations` and `npm run automations:import` read each automation back and stop if any field differs.
- Some button and menu names in the lessons come from the documentation and may differ slightly in your version of GitHub.

## License

The workshop is available under the [MIT License](LICENSE). Vendored third-party assets retain their own notices, including the Primer notices in the [bundled stylesheet](.github/extensions/agentic-sdlc-canvas/assets/primer.css).
