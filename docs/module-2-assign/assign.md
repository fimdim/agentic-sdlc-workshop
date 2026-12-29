# Module 2: Assign to Copilot

In this lesson you hand the ready issue from [Module 1](../module-1-analyse/analyse.md) over to **Copilot cloud agent**. The analyst never assigns anyone: you read its analysis, decide, and assign Copilot yourself, with Copilot Fusion as the model. Then you watch Copilot work in a draft pull request, and you add a daily limit to what the analyst may spend.

You need: [Module 1](../module-1-analyse/analyse.md) finished, with the `blank-title` issue labeled `agent:ready`, and Copilot cloud agent enabled for your repository. About 30 minutes. Analysis, cloud agent sessions and code reviews each use AI credits.

## Step 1: Check that Copilot can be assigned

Run the doctor:

```bash
npm run doctor
```

You should see *Copilot cloud agent can be assigned* pass. It checks that Copilot is in the list of people and agents you can assign in this repository. Under **Issue analyst: agentic workflow**, *The issue-analyst workflow is compiled* should pass too.

If it fails, Copilot cloud agent is not enabled for the repository. Assignment is governed by the **Copilot in the cloud** policy, which is on by default for eligible members, subject to enterprise and organization policies and the organization's repository access. With Copilot Business or Enterprise, an administrator must enable the Copilot cloud agent policy. Repository owners and administrators can also turn Copilot off for one repository. Ask the owner to check these settings.

## Step 2: Read the analysis and decide

The analyst gives an opinion. You make the decision. Read its comment on the `blank-title` issue:

```bash
gh issue view <blank-title-issue-number> --json labels,comments --jq '{labels: [.labels[].name], comments: [.comments[].body]}'
```

You should see `agent:ready`, `type:bug` and one comment that ends with "A person can now assign Copilot to this issue.", followed by the gh-aw footer with `<!-- gh-aw-workflow-call-id: <owner>/<repo>/issue-analyst -->`.

Check the comment against the ready rules from Module 0:

- Is the request one small change in `site/`, `tests/` or `docs/`?
- Are the acceptance criteria clear enough to write a test?
- Do the likely files and the risks make sense to you?

If you agree, go to Step 3. If you do not, change the verdict instead: remove `agent:ready`, add `agent:needs-info` and write your questions in a comment. A wrong "ready" verdict would start a cloud agent session nobody needs. This check is why a person hands over in this workshop.

## Step 3: Assign Copilot by hand

Assign the `blank-title` issue to Copilot. In the app's **Flow tracker**, select that issue and choose **Pin this issue**. Confirm the repository and open the issue in the app to inspect it, or follow **Issue on GitHub** for the assignment controls:

1. Open the issue.
2. In the right side menu, select **Assignees**.
3. Select **Copilot** from the list. If a prompt field or repository and branch dropdowns appear, leave the defaults. In the model picker, choose **Copilot Fusion**. If you do not see it, choose **Auto**. Then confirm.

Or use the terminal:

```bash
gh issue edit <blank-title-issue-number> --add-assignee "@copilot"
```

The terminal form is not supported on GitHub Enterprise Server. Assigning an issue to Copilot from the web page is documented as a public preview in [Use Copilot cloud agent on GitHub](https://docs.github.com/en/copilot/how-tos/use-copilot-agents/cloud-agent/use-cloud-agent-on-github). The terminal form has no model picker, so Copilot uses Auto. See [Changing the AI model for Copilot cloud agent](https://docs.github.com/en/copilot/how-tos/use-copilot-agents/cloud-agent/changing-the-ai-model).

You should see **Copilot** under **Assignees**. Copilot reads the issue title, description and existing comments, including the analyst's comment. It does not see comments you add later.

Copilot Fusion lets Copilot pick the models for each part of the task. This is the place in the factory where Fusion does the most work: the cloud agent writes and tests the change. The analyst in Module 1 cannot use Fusion, because agentic workflows use Copilot's bring-your-own-key routes; it uses gh-aw model routing instead.

Leave the `make-it-nicer` issue as it is: it waits for answers from a person.

## Step 4: Watch the cloud agent and the draft pull request

Copilot works on a branch that starts with `copilot/` and opens a **draft** pull request that refers to the issue. It needs a few minutes. List the pull requests and open yours:

```bash
gh pr list
gh pr view <pr-number> --web
```

You should see a **draft** pull request from a `copilot/...` branch that refers to the `blank-title` issue. Copilot works through these places:

- **The session log.** Open the agents panel (available from any page on GitHub) or your Copilot home page at `https://github.com/copilot`, then select the session. Every commit message from Copilot also links to the session log. The log shows Copilot's reasoning and the tools it used. The [session documentation](https://docs.github.com/en/copilot/how-tos/copilot-on-github/use-copilot-agents/manage-and-track-agents) describes it. Select **Stop session** there if you want to end a session.
- **Your Module 0 work.** Near the start of the log, look for the setup steps from `copilot-setup-steps.yml`. Later, look for the repository rules from `.github/copilot-instructions.md`: small changes in `site/` and `tests/`, a test for the behavior, and a run of `npm test`. [Module 0.3](../module-0-foundation/03-context.md) explains these files.
- **The pull request.** The description should say what changed, why, how it was tested and `Closes #<issue-number>`. Copilot then asks you for a review.

Check where the change landed:

```bash
gh pr diff <pr-number> --name-only
```

You should see files under `site/` and `tests/`, and maybe `docs/`. You should not see `.github/`. If you do, the instructions failed: do not merge, and tell your facilitator.

By default, Actions workflows wait for approval on pushes from Copilot. Look at the changes first, especially anything under `.github/workflows/`. If prompted, select **Approve and run workflows** in the merge box. The [cloud agent guide](https://docs.github.com/en/copilot/how-tos/use-copilot-agents/cloud-agent/use-cloud-agent-on-github) describes it. Leave the pull request open: you review it in [Module 3](../module-3-review/review.md).

## Step 5: Set limits

The analyst starts on every new issue, so it needs limits. The workflow already has some. Read the frontmatter of `.github/workflows/issue-analyst.md`:

| Setting | What it limits |
| --- | --- |
| `timeout-minutes: 10` | How long the Copilot step of the agent may run |
| `max-ai-credits: 200` | The AI credits one run may use |
| `max-daily-ai-credits` | The AI credits this workflow may use per day. The compiled default is 5000, which a repository variable `GH_AW_DEFAULT_MAX_DAILY_AI_CREDITS` can change |
| `max: 1` on each safe output | How many calls one run may make: one label call and one comment |
| `allowed` | Which labels the analyst may add |

The [cost management reference](https://github.github.com/gh-aw/reference/cost-management/) states that one AI credit is 0.01 US dollars. So 200 credits is a ceiling of about 2 US dollars for the `agent` job. Threat detection has its own cap of 400 credits (`GH_AW_DEFAULT_DETECTION_MAX_AI_CREDITS`), so the worst case for one run is about 6 US dollars. These are ceilings, not estimates of what a run costs. The compiled workflow also has job timeouts: 60 minutes for the `agent` job and 10 for the `detection` job. The cloud agent session you started in Step 3 is billed separately.

Add a daily cap. Open `.github/workflows/issue-analyst.md` and add one line under `max-ai-credits: 200`:

```yaml
max-ai-credits: 200
max-daily-ai-credits: 1000
```

The `assign` solution holds the same change: `npm run solution -- assign` shows it. **PAT fallback only:** if you copy the solution with `--apply`, remove `copilot-requests: write` again as in [Module 1 Step 2](../module-1-analyse/analyse.md).

Compile and check that the lock file carries the value:

```bash
gh aw compile --strict
git grep -n GH_AW_MAX_DAILY_AI_CREDITS -- .github/workflows/issue-analyst.lock.yml
```

You should see `GH_AW_MAX_DAILY_AI_CREDITS: "1000"`. When the previous 24 hours already exceed the cap, the `activation` job warns, opens an issue and skips the `agent` job, and the `conclusion` job reports the failure. The check looks back, so one run can still go over the cap. Manual runs, such as `gh aw run`, are not stopped by the daily cap. Commit and push both files:

```bash
git add .github .gitattributes
git commit -m "Set a daily AI credit cap for the issue analyst"
git fetch origin
git rebase origin/main
git push origin HEAD:main
```

[Module 5](../module-5-operate/operate.md) shows how to see what the workflow spent.

## Check yourself

- Who starts the coding agent? A person, after reading the analysis. The workflow has no safe output that can assign anyone.
- Why does a person hand over? The analysis can be wrong, and every assignment starts a cloud agent session that uses AI credits.
- What do you do when you disagree with `agent:ready`? Replace it with `agent:needs-info` and ask your questions in a comment.
- Which setting stops the analyst from spending too much in one day? `max-daily-ai-credits`.
- Who can approve Copilot's pull request? Not the person who asked Copilot to work. [Module 3](../module-3-review/review.md) covers the options.

## Troubleshooting

**Copilot is missing from the Assignees list.**

Copilot cloud agent is not enabled for the repository. Run `npm run doctor` to see *Copilot cloud agent can be assigned*, and ask the owner to check the settings listed in Step 1.

**Copilot is assigned, but no pull request appears.**

Open the session in the agents panel and read why it stopped. A vague issue and a failed setup step are common causes.

**The `test` check on the Copilot pull request never starts.**

Check **Copilot workflow approval** in `npm run doctor`. If prompted, inspect the changes and select **Approve and run workflows** in the merge box. Otherwise check the **Actions** tab for the `CI` run.

**`git grep` finds no `GH_AW_MAX_DAILY_AI_CREDITS: "1000"`.**

The line is missing from the Markdown or the lock file was not recompiled. Check the frontmatter, run `gh aw compile --strict` again and commit both files.

## Going further

- Read the [cost management reference](https://github.github.com/gh-aw/reference/cost-management/) for the other limits, such as `skip-if-match`.
- Continue with [Module 3: Review](../module-3-review/review.md). The guardrails and the weekly report follow in [Module 5](../module-5-operate/operate.md).
