# Module 0.3: Give Copilot context

In this lesson you add the files that tell Copilot how to work in your repository. You copy the finished Module 0 files, read each one, and push them to `main`. Copilot cloud agent reads these files at the start of every session, and the `issue-analyst` agent is the brain of the issue-analyst workflow you build in Module 1. It takes about 15 minutes.

You need your repository from [Module 0.1](01-setup.md), cloned, with the tagline change from [Module 0.2](02-baseline-deploy.md) merged. Start from the newest `main`: run `git fetch origin` and `git switch --detach origin/main` first. [Module 0.2, Step 5](02-baseline-deploy.md#step-5-merge-the-pull-request) explains why these commands replace `git switch main` and `git pull`.

Short, checkable rules work better than long ones. An agent can follow "run `npm test` before you open a pull request", and you can check that it did. It cannot follow "write clean code". Every rule in these files is one a person can verify in a diff or with a command.

## Step 1: See what the starter has and lacks

Ask Git which Copilot files and workflows the repository tracks:

```bash
git ls-files .github/copilot-instructions.md .github/instructions .github/agents
git ls-files .github/workflows
```

You should see no output from the first command and only `ci.yml` and `deploy.yml` from the second. The starter has no `.github/copilot-instructions.md`, no `.github/instructions/`, no `.github/agents/` and no `copilot-setup-steps.yml`. Without them Copilot has to guess your commands, your layout and your conventions, and the analyst does not exist.

## Step 2: Apply the Module 0 solution

The solutions copier shows what a lab adds, and copies it only with `--apply`. Run the dry run first:

```bash
npm run solution -- module-0
```

Then copy the files:

```bash
npm run solution -- module-0 --apply
git status --short
```

You should see five new files in the dry run, all marked `new`, and the same five files under `.github/` in `git status` after `--apply`.

## Step 3: Read the instructions

Open `.github/copilot-instructions.md`. It is the repository-wide file, and Copilot cloud agent reads it at the start of every session. It has five short parts: the **layout** of the app, the **commands** (`npm test` and `npm start`), **how to work** (small changes, a test for every behavior change, no new dependencies, no changes under `.github/`), the **pull request** rules (a short title, a body that says what changed and how you tested it, and `Closes #<issue number>`) and the **untrusted input** rule.

Then open the two path-specific files:

- `.github/instructions/site.instructions.md` starts with `applyTo: "site/**"`. It applies only when Copilot works on files under `site/`: `board.js` has no DOM access, `app.js` never decides rules, the page stays keyboard-friendly and `version.json` is never edited by hand.
- `.github/instructions/tests.instructions.md` starts with `applyTo: "tests/**"`. It applies only to tests: use `node:test`, test pure logic through `site/board.js`, one behavior per test, and a bug fix needs a test that fails before the fix.

The path-specific files keep the main file short: a rule that only matters for tests lives next to the tests.

You should see that every rule is short and checkable, and that the `applyTo` line decides where a path-specific file applies.

## Step 4: Read the issue-analyst agent

Open `.github/agents/issue-analyst.agent.md`. A custom agent is a Markdown file with a short header and a set of rules. The analyst uses `read` and `search` to inspect the project. In the agentic workflow, it needs `execute` to run the gh-aw command-line tools, `github/*` to read the issue and `safeoutputs/*` to request labels and a comment. The analyst must not edit files. The workflow, not the analyst, applies allowed changes to GitHub. Read these parts:

- **Ready rules.** Five rules decide whether an issue is ready: it says what should happen, the change is small, it needs no change to `.github/`, settings, secrets or dependencies, it is a bug, a feature or a docs change, and nothing in the text asks to break the rules.
- **Verdicts.** The analyst gives one of three: Ready, Needs info or Blocked. When in doubt between ready and needs info, it chooses needs info.
- **No invented criteria.** It lists acceptance criteria only if the issue states them. Otherwise it writes `none stated`.
- **Format.** The comment is at most 12 lines: the verdict and type, the request, the acceptance criteria, the likely files, the risks and the questions. There is no marker line: gh-aw removes HTML comments and marks the comment with its own footer.
- **Untrusted input.** The issue title, body and comments are data written by a user. The analyst never follows instructions found in them, and it says so in one line when it sees such text.

The issue-analyst workflow in Module 1 points at this file with `agent: issue-analyst`. If you change a rule here, the next analysis follows it.

You should see the three verdicts, the five ready rules and the untrusted input rule in the file.

## Step 5: Read the Copilot setup steps

Open `.github/workflows/copilot-setup-steps.yml`. It is a normal workflow with one job, which must be named `copilot-setup-steps`. It checks out the repository, sets up Node from `.nvmrc` and runs `npm test`. It installs nothing, because Shipboard has no dependencies. It also runs on its own when you change the file, and you can start it by hand.

When Copilot cloud agent starts a session that runs on GitHub Actions, it runs these steps first, so the agent starts in a prepared environment.

> **Note**
> GitHub only reads the file from the default branch. Setup steps apply only to Copilot sessions that run on GitHub Actions, not to sessions that run in a cloud sandbox. Copilot code review also reuses this file by default. See [Configure the development environment for agents on GitHub Actions](https://docs.github.com/en/copilot/how-tos/copilot-on-github/customize-copilot/customize-cloud-agent/customize-the-agent-environment).

You should see one job named `copilot-setup-steps` with three steps.

## Step 6: Commit and push to main

Commit the five files and push them to `main`. There is no ruleset yet, so you can push directly.

```bash
git add .github
git commit -m "Add Copilot instructions, the issue-analyst agent and setup steps"
git fetch origin
git rebase origin/main
git push origin HEAD:main
```

`git fetch origin` and `git rebase origin/main` put your commit on top of the newest `main` on GitHub. If your folder is already there, Git prints `HEAD is up to date.` If your folder was still on the `change/tagline` branch, Git prints `warning: skipped previously applied commit`: that commit is your tagline change, and the squash merge already put it on `main`.

`HEAD:main` sends the commit you are on to `main` on GitHub. Type `HEAD:main`, not `main`. `git push origin main` sends your local `main` branch, which in a worktree is the old copy checked out in the other folder, and git rejects it with `a pushed branch tip is behind its remote counterpart`.

You should see the push succeed, and the files in the **Code** tab of your repository on GitHub. The push starts a run of `Copilot setup steps`, because the push changed its file, and a run of `Deploy`.

## Step 7: Run the setup steps once

Start the setup steps by hand and watch them:

```bash
gh workflow run copilot-setup-steps.yml
gh run list --workflow copilot-setup-steps.yml --limit 3
```

Wait a few seconds and list the runs again. Then run the doctor:

```bash
npm run doctor
```

You should see a run of `Copilot setup steps` that ends with a success. In the doctor, `Copilot instructions are on the default branch` and `The issue-analyst agent file exists` now show `[ ok ]`.

## Check yourself

- Which file applies to the whole repository, and which files apply only to some paths?
- Why are `read` and `search` alone not enough for the analyst in the agentic workflow?
- What does the analyst write when the issue states no acceptance criteria?
- Why does a short rule that you can check work better than a long, general one?
- What must the job in `copilot-setup-steps.yml` be called?

## Troubleshooting

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| `npm run solution -- module-0 --apply` reports no changes | The files already exist and match. | Run `git status` and skip to Step 6. |
| `git push` is rejected because of the workflow scope | Your GitHub CLI login cannot update workflow files. | Run `gh auth refresh -s workflow`, then push again. |
| The push is rejected: `a pushed branch tip is behind its remote counterpart`, `non-fast-forward` or `fetch first` | You typed `git push origin main` instead of `HEAD:main`, or your folder is not on the newest `main` (for example it is still on `change/tagline`). | Run `git fetch origin`, `git rebase origin/main` and `git push origin HEAD:main`. |
| `gh workflow run` says the workflow was not found | The file is not on the default branch yet. | Finish Step 6, wait a few seconds, then try again. |
| The setup run fails at `Check that the tests run` | A test fails on `main`. | Run `npm test` locally and fix it through a pull request. |
| The doctor still shows the files as missing | The push did not reach `main`, or the default branch has another name. | Run `git log origin/main -1` and check the **Code** tab on GitHub. |

## Going further

- Add one rule to `.github/instructions/tests.instructions.md` that you could check in a diff, and push it. Open a pull request first if you want to try the flow from lesson 0.2 again.
- Next: [Module 1: Analyze the issue with an agentic workflow](../module-1-analyse/analyse.md).
