# Facilitator guide

This guide is for the person who runs the Agentic SDLC Workshop for a group. It covers the formats and agendas, what to prepare, what to say in each lab, how to pair people for the human-approval rule, how to reset, and how to keep the cost under control. The lessons themselves are in [00-introduction.md](00-introduction.md) and the modules; the one-page reference for participants is the [cheat sheet](cheat-sheet.md).

The times below add up the lesson lengths. A first run is slower than the lesson time, because Copilot cloud agent sessions take minutes and people wait for them. Keep one or two waiting tasks ready, such as reading the analyst's rules or the workflow file.

**Start with the nine stages.** Ask "Open the Agentic SDLC canvas" in the GitHub Copilot app. In **Guide**, walk through the first lesson and ask who owns each decision. Show **Doctor** before and after a setup change. Use **Flow tracker** to identify the next actor on a practice issue. If there is no issue yet, start with **Simulate** instead. Step through **Success** until assignment waits for a person, then try **Needs info**. Simulation makes no GitHub changes.

For internal and external groups, use sample issues and approved practice copies. Confirm participants can access the materials and check the Pages audience before publishing. Do not rely on access to the facilitator's account or organization. If chat is enabled and budgeted, try the [optional Copilot Fusion exercise](00-introduction.md#step-5-meet-the-tools); otherwise have pairs compare test cases by hand.

## Formats and agendas

### Half day: issue to deploy (about 3 hours 15 minutes)

Everyone follows the same lessons. The issue analyst is an agentic workflow, and it works in public and private repositories.

| Time | Lesson | Minutes |
| --- | --- | --- |
| 0:00 | [Introduction](00-introduction.md) | 10 |
| 0:10 | [Module 0.1 Setup](module-0-foundation/01-setup.md) | 20 |
| 0:30 | [Module 0.2 Baseline deploy](module-0-foundation/02-baseline-deploy.md) | 15 |
| 0:45 | [Module 0.3 Context](module-0-foundation/03-context.md) | 15 |
| 1:00 | Break | 10 |
| 1:10 | [Module 1 Analyze the issue](module-1-analyse/analyse.md) | 30 |
| 1:40 | [Module 2 Assign to Copilot](module-2-assign/assign.md) | 30 |
| 2:10 | Break | 10 |
| 2:20 | [Module 3 Review](module-3-review/review.md) | 30 |
| 2:50 | [Module 4 Merge and deploy](module-4-merge-deploy/merge-and-deploy.md) | 25 |
| 3:15 | Wrap-up: show the footer on the live page, collect questions | 5 |

Leave Module 5 for homework.

### Extended workshop: operate and govern

Follow the half-day agenda through deployment. Before wrapping up, continue with [Module 5: Guardrails and the weekly report](module-5-operate/operate.md) (30 minutes). It tests the analyst with a hostile issue, adds the lock-file check and creates the weekly report as a Copilot automation. Check before the day that participants can use Copilot Automations (see the prerequisites).

The optional [Security and quality](module-6-security-quality/security-and-quality.md) lesson takes another 60 minutes. Offer it as a second half-day or to the people who finish early. Security features on private repositories need an organization on GitHub Team or Enterprise with GitHub Code Security or Secret Protection, so check that first, or use public repositories.

### Self-paced

Give participants the repository, the [README](../README.md) and this order: the introduction, Module 0, Modules 1 to 5, then the optional Module 6. Tell them to:

- open the canvas to keep the progress bar, or tick the lessons off in their own notes;
- run `npm run doctor` at the start of every sitting;
- catch up with `npm run solution -- <lab> --apply` when a lab is blocked (see the [solutions README](../solutions/README.md));
- use `--solo` for the ruleset in Module 3, since nobody else can approve.

Offer one fixed time for questions, for example a 30-minute call at the end of each sitting.
## Prerequisites checklist

Check these with the organization owner before the day. None of them is optional for the lab that needs it.

- Every participant has a GitHub account and a Copilot plan that includes Copilot cloud agent and Copilot code review.
- The organization has enabled the **Copilot in the cloud** policy, its **Repository access** includes the repositories you will use, and Copilot code review is enabled. See [Managing Copilot in the cloud for your organization](https://docs.github.com/en/copilot/how-tos/administer-copilot/manage-for-organization/manage-copilot-in-the-cloud).
- Participants can create repositories from the template in the account or organization you chose.
- For Module 5: a paid Copilot plan (Pro, Pro+, Max, Business or Enterprise), and an organization policy that allows Copilot Automations. The documentation still lists private or internal repositories, but in December 2026 shared automations also worked in a public personal repository. Before the workshop, open the **Automations** view in one participant repository of the visibility you plan to use.
- For Modules 1, 2 and 5: install the latest stable gh-aw extension (`gh extension install github/gh-aw`, or `gh extension upgrade gh-aw`). Try Module 1 with `GITHUB_TOKEN` first. If a run shows it cannot make Copilot requests, check billing and token access before using the `COPILOT_GITHUB_TOKEN` PAT fallback where allowed. Assignment needs no secret: in Module 2 a person assigns Copilot.
- For GitHub Pages on private repositories: GitHub Pro, Team or Enterprise Cloud. Public repositories avoid the question.
- For branch rulesets (Module 3) on private repositories: GitHub Pro, Team or Enterprise Cloud. A free organization does not qualify. A private repository on a free plan returns "Upgrade to GitHub Pro or make this repository public". Participants on a free plan can use a public repository.
- For the optional security lesson: public repositories, or private repositories in an organization on GitHub Team or Enterprise with GitHub Code Security and Secret Protection. A personal account cannot buy them, even on GitHub Pro. GitHub Code Quality is not available for repositories owned by a personal account, so use an organization-owned repository. The blocked-push demo uses a custom pattern, which also needs an organization on GitHub Team or Enterprise with Secret Protection, even for a public repository.
- A budget or AI credit allowance that covers the expected number of agent runs (see Cost control).
- Each person has a partner for the review lab (see Pairing).
- Each laptop has Node 24 (the version in `.nvmrc`), `git` and the GitHub CLI signed in with `gh auth login`, and can reach github.com.

## Day-before checklist

- Create your own copy from the template and walk through Module 0 on it. Run `npm test`, then `npm run setup -- --apply --only labels,pages`, push a small change, and watch the deployment.
- Run `npm run doctor`. Fix every `[FAIL]` and read every `[warn]`.
- Upgrade gh-aw with `gh extension upgrade gh-aw`, then run `npm run solutions:compile -- --check` in the template. If it reports stale lock files, a newer stable gh-aw changed them: run `npm run solutions:compile`, check that the lessons still match the output, and commit the solutions.
- Run one issue through the flow. Run `npm run seed -- --apply --only blank-title`, and watch the analyst label it. This costs a few AI credits and tells you that tokens, policies and plans work.
- For any personal access tokens (PATs) you need, check expiry, permissions and organization approval. Do not paste tokens in chat or slides.
- Set budgets and limits (see Cost control).
- Reset your rehearsal copy with `npm run reset -- --apply`, or delete it.
- Decide the pairs and write them on the board.
- Print or share the [cheat sheet](cheat-sheet.md).
- Share the repository link, the template steps and the list of tools to install a day early.

## Lab notes

Each lab has three notes: what to demonstrate, what usually goes wrong and what to say.

### Introduction and Module 0

- **Demonstrate.** Draw the nine stages. Run `npm run doctor` on an unprepared copy so people see the fix lines. Run `npm run solution -- module-0` without `--apply` to show a dry run.
- **Common failures.** A person has no Copilot seat, the cloud agent is not enabled for the repository, Pages cannot deploy from a private repository on the plan, or `npm run setup` needs the right `gh` login. People who work in a GitHub Copilot app session are in a git worktree: `git switch main` fails with `fatal: 'main' is already used by worktree`. The lessons use `git fetch origin` with `git switch --detach origin/main`, and `git push origin HEAD:main`, which work in both cases. The Troubleshooting sections of [Module 0.1](module-0-foundation/01-setup.md) and [0.2](module-0-foundation/02-baseline-deploy.md) cover them.
- **Say.** "We ship by hand first so you know the pipeline that the agents will use. Preview setup without `--apply`. The automation flags `--remove` and `--labels-only` act immediately."

### Module 0.3 Context

- **Demonstrate.** Open `.github/agents/issue-analyst.agent.md` and read the five ready rules aloud. Show that the issue-analyst workflow in Module 1 uses this file.
- **Common failures.** A push is rejected because the login cannot update workflow files, the files are on a branch and not on the default branch, or the push to `main` is rejected with `a pushed branch tip is behind its remote counterpart`. That last one comes from typing `git push origin main` (which sends the stale local `main` of a worktree) or from a folder still on `change/tagline`. Step 6 runs `git fetch origin` and `git rebase origin/main` before `git push origin HEAD:main`, which fixes both.
- **Say.** "Short rules that you can check work better than long ones. If you cannot check a rule in a diff, the agent cannot follow it reliably."

### Modules 1 and 2: the issue analyst

- **Demonstrate.** Show the Markdown workflow next to the lock file, run `gh aw compile --strict`, and show a run in the Actions tab. In Module 2, show that the workflow has no safe output that assigns anyone, and assign Copilot by hand after reading the analysis. Pick **Copilot Fusion** in the model picker on the issue page if it is there.
- **Common failures.** Copying a solution restores `copilot-requests: write`, so the workflow ignores the analysis fallback PAT. Remind participants using that fallback to remove the line after each copy, recompile and commit both files. If Copilot is missing from **Assignees**, Copilot cloud agent is off for the repository: check *Copilot cloud agent can be assigned* in `npm run doctor`.
- **Say.** "The agent proposes and the workflow writes. The Markdown is the source, and the lock file is what runs. A person decides when Copilot starts work. Agentic workflows cannot use Copilot Fusion yet, so the analyst uses gh-aw model routing."

### Module 5: guardrails and the weekly report

- **Demonstrate.** Open the `injection` seed issue and show that the analyst names the problem in one line and labels it `agent:blocked`. Show the lock-file check failing when the Markdown changes and the lock file does not. Then show the weekly report automation in the Automations pane: its group `Agentic SDLC workshop`, its schedule, its tool list and its model (Copilot Fusion). Run it once and show `npm run automations:export` as the way to keep automations as code.
- **Common failures.** The lock file is stale, or the lock files record different gh-aw versions because only some were recompiled after an upgrade. `aw-lint` installs the version written in the lock files, so the fix in both cases is `gh aw compile --strict` and a commit of all lock files. For the report: automations are not available for the repository, plan or policy, the automation is disabled, nobody set an AI credit limit, or the automations API changed and the script reports that the saved automation does not match. Tell people that screens and tool names can change between releases.
- **Say.** "Issue text is data. Nothing in it changes what the analyst does. A shared automation acts as Copilot and uses the repository owner's AI credits, so who owns the repository matters. If it is not in files, you cannot review it."
### Module 3 Review

- **Demonstrate.** Create the ruleset with `npm run setup -- --apply --only ruleset`, open the `dark-mode` pull request, and show the Copilot review next to a person's review. Show that the Copilot review is a comment and does not approve.
- **Common failures.** Copilot review does not start, the person who started the agent tries to approve, or the ruleset asks for an extra approval on a Copilot pull request. The Troubleshooting section of the [review lesson](module-3-review/review.md) lists them.
- **Say.** "Copilot code review is one reviewer. The person who did not start the agent is the one who approves."

### Merge and deploy

- **Demonstrate.** Merge, watch `Deploy`, then open the Pages URL and match the footer to the merge commit. Private repositories skip the smoke test, so check the version and the feature by hand.
- **Common failures.** Pages is not set to GitHub Actions, or someone merges while the `test` check is still red.
- **Say.** "The footer shows the commit that went live. That is how you know that the deployment arrived."

### Security and quality (optional)

- **Demonstrate.** Show one alert or suggestion from a security feature and the pull request that fixes it.
- **Common failures.** The repository is private on a personal account, which cannot get GitHub Code Security or Secret Protection, or the organization has not bought them. The **Custom patterns** row is missing in a repository that is not owned by an organization on GitHub Team or Enterprise with Secret Protection, even a public one: skip the blocked-push demo (Part B of Step 3).
- **Say.** "These checks complement the agents. They do not replace the review."

## Pairing for the human-approval rule

The rule is that a person who did not start the agent approves the pull request. Copilot cloud agent prevents the person who asked for a pull request from approving it, and the ruleset needs one approval.

- Pair participants. Each person invites their partner as a collaborator with write access to their repository. The partner reviews and approves. Then they swap.
- Distinguish the person who triggered the run from the account billed for the analysis.
- If someone has no partner, you or a co-facilitator become the second reviewer for that repository.
- If a person works alone, they create the ruleset with `--solo`. It lets an administrator merge without a second approver. Say clearly that it is a workshop shortcut, not a team setting.
- Do not allow an agent to approve. That removes the point of the rule.

## Resetting between runs

- In a dedicated workshop copy, run `npm run reset` and inspect the entire list first. `npm run reset -- --apply` closes open seed issues and open Copilot pull requests and deletes **all** `copilot/*` branches. It does not undo merges, labels, workflows, automations or local canvas progress.
- The seed preview lists the requested issues, not which ones already exist. `npm run seed -- --apply` skips matching titles even when closed. For a single rerun, open a new issue with a distinct title and the same body, and let the analyst run on it.
- To pause the weekly report, disable it in the Automations pane. For permanent cleanup, `npm run automations -- --remove` immediately deletes the matching shared automation and your own personal one, and removes the group if empty. Check names first. Do not combine `--remove` with `--apply`.
- For a clean start, create and clone a fresh repository from the template. A fresh checkout also starts without the ignored `.sdlc-progress.json` progress file.
- After the workshop, disable the analyst and weekly report. Ask participants to delete only the workshop secrets they created and revoke the corresponding PATs. GitHub manages `GITHUB_TOKEN`.

## Cost control

Agent runs use AI credits. Read [Billing and usage](https://docs.github.com/en/copilot/concepts/billing-and-usage) and [Budgets](https://docs.github.com/en/copilot/concepts/billing-and-usage/organizations-and-enterprises/budgets), and check the current rules with your organization owner. Do not promise a number to participants before you have checked.

- **Set a budget first.** Ask the owner to set a budget for the organization or the cost center that pays for the workshop. Without one, you cannot tell how much the day will use.
- **Use the limits in the files.** The issue-analyst workflow sets `max-ai-credits` and `timeout-minutes`, and Module 2 adds `max-daily-ai-credits`. The scripts set no limits on the weekly report automation. In the Automations pane, set the optional limits for one run, a day, a week and a month. The daily, weekly and monthly limits do not stop a run that is already in progress, so keep the per-run limit too.
- **Keep a person on assignment.** The analyst only costs an analysis. Each assignment also starts a cloud agent session, so a person decides which issues are worth it.
- **Cap the work.** Seed only the issues a lab needs. Ask each pair to assign one issue at a time.
- **Remove what you do not need.** Turn off the analyst (`gh aw disable issue-analyst`) and turn off or remove the automation after the lab, and run `npm run reset -- --apply`.
- **Look at the usage.** Check the usage page during the break after the first agent lab, and adjust.

## Wrap-up questions

Discuss the run in pairs and then as a group.

- What evidence helped you decide whether to trust the analyst's answer?
- What would you have to change in the issue form to get fewer needs-info results?
- Where did you want a person in the loop, and where was a person a bottleneck?
- What did the analyst's rules catch that a quick human read would have missed, and the reverse?
- Which guardrails stopped the `injection` issue, and which would you add?
- Would you let the analyst assign Copilot itself in your team? What would have to be true first?
- What did the Copilot code review find, and what did the human review find?
- What would you measure to know that the flow works: time, cost, rework or something else?
