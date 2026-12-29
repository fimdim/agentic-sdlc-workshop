# Cheat sheet

One page for the Agentic SDLC Workshop. Keep it open while you work.

## The flow

| # | Stage | Who does it | What happens |
| --- | --- | --- | --- |
| 1 | Issue written | Person | You write the issue from the issue form, with acceptance criteria. |
| 2 | Analyzed | Agent | The analyst reads the issue and the repository and posts a short analysis. |
| 3 | Marked ready | Agent | An eligible issue gets `agent:ready`. The rest get `agent:needs-info` or `agent:blocked`. |
| 4 | Assigned to Copilot | Person | A person reads the analysis and assigns Copilot. The analyst never assigns anyone. |
| 5 | Draft pull request | Copilot | Copilot cloud agent works in a `copilot/` branch and opens a draft pull request that closes the issue on merge. |
| 6 | Copilot code review | Copilot | The ruleset requests a Copilot code review on the pull request. |
| 7 | Human approval | Person | A person who did not start the agent reviews the change, the checks and the Copilot review, and approves. |
| 8 | Merged | Person | A person merges the pull request into `main`. |
| 9 | Deployed | CI | `Deploy` publishes `site/` to GitHub Pages. Check the version by hand in private repositories, where the smoke test is skipped. |

Stages 2 and 3 run in the issue-analyst agentic workflow (gh-aw). A person assigns Copilot in stage 4. In Module 5 a Copilot automation writes a weekly report about the flow.

## Labels

| Label | Meaning |
| --- | --- |
| `agent:ready` | The analyst checked the issue: an agent can work on it. |
| `agent:needs-info` | The analyst needs answers from a person before an agent can start. |
| `agent:blocked` | Out of scope for agents, or a stage failed: a person decides. |
| `type:bug` | Something does not work as documented. |
| `type:feature` | A new capability or a change in behavior. |
| `type:docs` | Documentation only. |
| `type:question` | A question rather than a change request. |

gh-aw removes HTML comments from what the agent writes and adds its own footer instead: the analyst's comment carries `<!-- gh-aw-workflow-call-id: <owner>/<repo>/issue-analyst -->`. The weekly report issue is titled `[factory report] <year>-W<week>` and starts with `<!-- sdlc:factory-report -->`. The analyst ignores it.

## Commands

Preview the `npm` commands below by leaving out `--apply`. The separate `npm run automations` flags `--remove` and `--labels-only` act immediately. The `gh` and Git commands do not use this preview convention.

| Command | What it does |
| --- | --- |
| `npm test` | Runs the tests. |
| `npm start` | Serves `site/` locally and prints the address. |
| `npm run setup -- --apply --only labels,pages` | Sets up labels and GitHub Pages and checks Copilot workflow approval (Module 0). |
| `npm run setup -- --apply --only ruleset` | Branch ruleset (Module 3). Add `--solo` to let admins bypass the approval. |
| `npm run doctor` | Read-only checks of your setup, the issue-analyst workflow and the weekly report automation. |
| `npm run track` | Shows which stages one issue has reached. Add `-- --issue <number>` to pick the issue. |
| `npm run seed -- --apply` | Creates the seed issues. Add `--only <key>` for one. |
| `npm run reset -- --apply` | Closes open seed issues and Copilot pull requests, deletes all `copilot/*` branches. Does not undo merges or make closed seed titles reusable. |
| `npm run solution -- <lab> --apply` | Copies a lab's finished files. Without `<lab>` it lists the labs. |
| `npm run automations -- --apply` | Module 5: creates the weekly report automation with Copilot Fusion (`"model": "auto"`). |
| `gh aw compile --strict` | Compiles the workflow Markdown to a lock file. Commit both files. |
| `gh aw run issue-analyst --raw-field issue_number=<issue-number>` | Starts the analyst by hand on one issue. This uses AI credits. |
| `gh workflow run <file>` | Starts a workflow that has a manual trigger. |
| `gh pr checks --watch` | Watches the checks of the current branch's pull request. |
| `git fetch origin` then `git switch --detach origin/main` | Puts your folder on the newest `main`. Use it instead of `git switch main` and `git pull`: it also works in a worktree, such as a GitHub Copilot app session. |
| `git push origin HEAD:main` | Pushes the commit you are on to `main`. Works in a worktree. Run `git fetch origin` and `git rebase origin/main` first so your commit is on top of the newest `main`. Only possible until Module 3 adds the ruleset. |
| `git switch --detach` | Leaves the current branch without changing files. Run it before `gh pr merge --delete-branch` on the branch you are on. |
| `gh run list --workflow deploy.yml --limit 1` | Shows the latest deployment. |

## When something is stuck

Look in this order: the **Actions** tab (every analyst run and every deploy), the Automations pane (every weekly report run), the issue timeline, the Copilot session log (open it from the issue or the pull request), `npm run doctor` and `npm run track`.

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| The `Deploy` workflow fails, or the footer shows an old version | Pages does not deploy from GitHub Actions, Pages is not available for your plan, or the deploy is not finished | Run `npm run setup -- --apply --only pages`, read the failing job in the run, then compare the footer with `git rev-parse --short=7 HEAD`. |
| `fatal: 'main' is already used by worktree at '<path>'` | Your folder is a git worktree, for example a GitHub Copilot app session, and `main` is checked out in another folder | Run `git fetch origin` and `git switch --detach origin/main`. To push to `main`, use `git push origin HEAD:main`. Do not follow advice to run `git worktree remove`: it deletes your session's folder. |
| A push to `main` is rejected: `a pushed branch tip is behind its remote counterpart`, `non-fast-forward` or `fetch first` | You typed `git push origin main` instead of `HEAD:main`, or your commit is not on top of the newest `main` | Run `git fetch origin`, `git rebase origin/main` and `git push origin HEAD:main`. |
| The issue gets no analysis comment | Actions is off, the workflow is missing from `main`, or Copilot authentication failed | Check the run in Actions. If `GITHUB_TOKEN` cannot make Copilot requests, check billing and token access. For the [Module 1 fallback](module-1-analyse/analyse.md), set `COPILOT_GITHUB_TOKEN` and remove `copilot-requests: write` after each copy. Run `gh aw compile --strict`, commit and push both files, then run `npm run doctor`. |
| The issue is `agent:ready` but nobody is assigned | This is expected: the analyst never assigns anyone | Read the analysis and assign Copilot under **Assignees** > **Copilot**, as in [Module 2](module-2-assign/assign.md). |
| No weekly report issue appears | Automations are not available for the repository, plan or policy, the automation is disabled, an AI credit limit is reached, or the report for this week already exists | Open the Automations pane, check the automation and its runs, then run `npm run doctor`. |
| Copilot is not in the assignee list | Copilot cloud agent is off for the repository or the organization, or your plan does not include it | Check the Copilot settings of the repository and the organization policy, then run `npm run doctor`. |
| Copilot is assigned but no draft pull request appears | The session stopped (a limit, a failed setup step, or an unclear issue) | Open the session log, read the last messages, fix the cause and assign Copilot again. |
| Copilot's pull request has no `test` check | Workflows may need approval | Check **Copilot workflow approval** in `npm run doctor`. If prompted, review the diff and select **Approve and run workflows** with write access. Otherwise check the **Actions** tab. See [Module 0.1](module-0-foundation/01-setup.md). |
| There is no Copilot code review | The ruleset is missing or does not request reviews | Run `npm run setup -- --apply --only ruleset`, then request a review from the **Reviewers** list. |
| The pull request cannot merge: approval required | The person who started the agent cannot approve its pull request, or the ruleset asks for one more approval on a Copilot pull request | Ask a second person to approve it and read the Troubleshooting section of the [review lesson](module-3-review/review.md). Working alone, create the ruleset with `--solo` and merge with the administrator bypass. |
| The analyst said needs info or blocked and you disagree | The issue does not meet the five ready rules, or it asks for something agents must not do | Read the questions, add the missing detail to the issue, and let a person set `agent:ready` once the rules are met. |

## Lessons

- [Introduction](00-introduction.md)
- Module 0: [Setup](module-0-foundation/01-setup.md), [Baseline deploy](module-0-foundation/02-baseline-deploy.md), [Context](module-0-foundation/03-context.md)
- Module 1: [Analyze the issue](module-1-analyse/analyse.md)
- Module 2: [Assign to Copilot](module-2-assign/assign.md)
- Module 3: [Review](module-3-review/review.md)
- Module 4: [Merge and deploy](module-4-merge-deploy/merge-and-deploy.md)
- Module 5: [Guardrails and the weekly report](module-5-operate/operate.md)
- Module 6: [Security and quality (optional)](module-6-security-quality/security-and-quality.md)
- For facilitators: [Facilitator guide](facilitator-guide.md)
