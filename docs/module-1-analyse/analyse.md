# Module 1: Analyze the issue with an agentic workflow

In this lesson you build the first agent of the factory: a **GitHub Agentic Workflow** (gh-aw) named *Issue analyst*. When someone opens an issue, the workflow reads the issue and your code, adds labels and posts one comment that says whether a coding agent can build the change. The analyst decides, a person hands over: it never assigns anyone. In [Module 2](../module-2-assign/assign.md) you read its analysis and assign Copilot yourself.

You write the workflow in Markdown. gh-aw compiles it into a hardened GitHub Actions workflow (a `.lock.yml` file). You commit both files. The workflow runs in your repository's Actions, with the permissions, the allow-list and the threat detection you can read in that file. That is why the analyst, which reads text that anyone with access can write, is an agentic workflow.

You need: Module 0 finished, a repository you can write to with GitHub Actions enabled, `gh` signed in, Node.js, and a Copilot license. About 30 minutes. Step 2 explains how to authenticate and where to check usage.

## Step 1: Install gh-aw

gh-aw is a GitHub CLI extension. Install the latest stable release, or upgrade it if you already have it:

```bash
gh extension install github/gh-aw
gh extension upgrade gh-aw
gh aw version
```

You should see `gh aw version` followed by the latest stable release tag, the same tag as on the [gh-aw releases page](https://github.com/github/gh-aw/releases/latest). The workshop pins no version. Every lock file you compile records the compiler version in its first line, and the lock-file check of Module 5 reads it from there.

## Step 2: Use GITHUB_TOKEN or choose the PAT fallback

The `copilot` engine runs the Copilot CLI inside GitHub Actions. The workflow uses the built-in `GITHUB_TOKEN` by default for model requests. You do not create this token or add it to repository secrets.

| Question | `GITHUB_TOKEN` (default) | Fine-grained personal access token (PAT) |
| --- | --- | --- |
| When to use it | Start here, including in private repositories owned by a personal account | Only if the built-in token cannot make Copilot requests and your policy allows PATs |
| Where to check usage | The billing account for the repository's Copilot requests | The PAT owner's Copilot usage |
| Who manages it | GitHub issues a short-lived token for each job | You create, store and renew `COPILOT_GITHUB_TOKEN` |

**Default:** Keep `copilot-requests: write` and go to Step 3. This permission lets the workflow request analysis, not change your code or issues. If the analyst labels and comments on the issues in Step 5, keep this setup. You should not need to create a PAT for analysis.

For organization repositories, ask an owner to check Actions token access and **Settings > Copilot > Policies > Copilot CLI > Allow use of Copilot CLI billed to the organization**. See [gh-aw authentication](https://github.github.com/gh-aw/reference/auth/#copilot-requests-write-permission) and [billing](https://github.github.com/gh-aw/reference/billing/).

**PAT fallback only:** If the built-in token cannot authenticate and PATs are allowed, set the secret once per repository using the instructions below. After copying the workflow in Step 3, remove the line marked `-` from its Markdown, then recompile in Step 4:

```diff
 permissions:
   contents: read
   issues: read
-  copilot-requests: write
```

This is a manual choice. With `copilot-requests: write` present, gh-aw ignores the PAT for model requests, even if the built-in token cannot authenticate. Every fresh copy of the `analyse` or `assign` solution restores the default.

1. Open the prefilled token page: `https://github.com/settings/personal-access-tokens/new?name=COPILOT_GITHUB_TOKEN&description=GitHub+Agentic+Workflows+-+Copilot+engine+authentication&user_copilot_requests=read`
2. Set **Resource owner** to your **user account**, not an organization.
3. Under **Permissions** > **Account permissions**, check that **Copilot Requests** is set to **Read**.
4. Select **Generate token** and copy the value.

Now store it as a repository secret. Run the command from your repository folder. It asks for the value, so the token does not stay in your shell history:

```bash
gh aw secrets set COPILOT_GITHUB_TOKEN
```

Paste the token when asked. Then list the secret names:

```bash
gh secret list
```

You should see `COPILOT_GITHUB_TOKEN` in the list. GitHub never shows the value again.

> **Warning**
> Treat the token like a password. Never paste it into an issue, a commit, a pull request or a chat. Do not pass it with `--value` on the command line: that keeps it in your shell history. If a token leaks, delete it on the token page and create a new one.

> **Note**
> The PAT owner needs an active Copilot license. Do not paste an OAuth token from `gh auth token` or a GitHub App token into this secret. It is for analysis only: the workflow never assigns anyone.

## Step 3: Apply the Module 1 solution and read the workflow

Preview what the finished Module 1 files are. A dry run changes nothing:

```bash
npm run solution -- analyse
```

You should see a list with a status per file: `new`, `changed` or `same`. It holds three Module 1 files (`.github/workflows/issue-analyst.md`, `.github/workflows/issue-analyst.lock.yml` and `.github/aw/actions-lock.json`) and the five Module 0 files (the analyst's agent file, the Copilot instructions and the setup steps). Module 0 files you already have show as `same`.

Copy the files into your repository:

```bash
npm run solution -- analyse --apply
```

Open `.github/workflows/issue-analyst.md`. **PAT fallback only:** remove `copilot-requests: write` now, as shown in Step 2. Leave the two `read` lines in place.

Read the file part by part. The top block between the `---` lines is the **frontmatter**: settings for the compiler. Everything below it is the **prompt** the agent reads.

| Part | What it says | Why it matters |
| --- | --- | --- |
| `on` | Runs when an issue is `opened` or `reopened`, and on `workflow_dispatch` with an `issue_number` input | Every new issue starts an analysis. The manual trigger lets you re-run one issue |
| `permissions` | `contents: read`, `issues: read` and, by default, `copilot-requests: write` | The agent can request analysis but cannot edit files or issues directly |
| `engine` | `id: copilot` and `agent: issue-analyst` | Uses the Copilot CLI and the custom agent in `.github/agents/issue-analyst.agent.md`, where the ready rules live |
| `model` | `router` | gh-aw [model routing](https://github.github.com/gh-aw/reference/model-routing/) picks a model and a reasoning effort for each run. Agentic workflows cannot use Copilot Fusion: they use bring-your-own-key routes, which Fusion does not support (see the [gh-aw FAQ](https://github.github.com/gh-aw/reference/faq/)) |
| `concurrency` | One group per issue number | Two runs for the same issue do not overlap |
| `timeout-minutes` and `max-ai-credits` | `10` and `200` | Hard limits on one run (you add a daily limit in Module 2) |
| `tools` | `edit: false`, and the GitHub `issues` and `repos` toolsets | The agent reads issues and files and cannot edit files |
| `safe-outputs` | `add-labels` and `add-comment` | The **only** ways the agent can change anything |

Look closely at the safe outputs:

```yaml
safe-outputs:
  add-labels:
    target: "*"
    allowed: [agent:ready, agent:needs-info, agent:blocked, type:bug, type:feature, type:docs, type:question]
    max: 1
    max-labels: 2
  add-comment:
    target: "*"
    max: 1
```

The agent cannot write to the repository. It asks for a label or a comment, and a separate job applies the request only if it fits these rules: a label from the allow-list, at most two labels in one call, one call, one comment. Any other label is rejected.

Now read the prompt below the frontmatter:

- **Mode: gated** says the analyst decides and a person hands over. It is the only mode in this workshop. For a ready issue it adds `agent:ready` and the type label, posts the comment and ends with "A person can now assign Copilot to this issue." It never assigns anyone.
- **Steps** are the order of work. Step 2 makes the analyst stop with `noop` when a person has already set a verdict label, or when the issue is a `[factory report]` from the weekly automation you add in Module 5. Step 5 asks for one comment in the analysis format and no marker line. gh-aw removes every HTML comment the agent writes (see [safe outputs](https://github.github.com/gh-aw/reference/safe-outputs/)) and adds its own hidden footer to the comment instead, such as `<!-- gh-aw-workflow-call-id: <owner>/<repo>/issue-analyst -->`. The workshop tools use that footer to find the analysis.

You should see five Module 0 files and three Module 1 files in your folder, and you can answer: where is the agent allowed to write? (Only through `add-labels` and `add-comment`, and only with the allowed labels.)

## Step 4: Compile, commit and push

Compile the Markdown into the Actions workflow:

```bash
gh aw compile --strict
```

Every compile validates the frontmatter schema and pins actions. Strict mode, which is on by default, also refuses write permissions on the agent, requires an explicit network configuration, and rejects wildcard domains and deprecated fields. You should see the compiler finish without errors, with `issue-analyst.lock.yml` next to `issue-analyst.md`.

Open `.github/workflows/issue-analyst.lock.yml`. It is long, and you do not edit it. Look for these parts:

- A comment header with `frontmatter_hash`, `body_hash` and `compiler_version`. The compiler uses them to detect a lock file that is out of date.
- Several jobs in order: `pre_activation`, `activation`, `agent`, `detection`, `safe_outputs` and `conclusion`.
- `pre_activation` checks the person who started the run. `GH_AW_REQUIRED_ROLES` is `admin,maintainer,write`, so only people with write access start the workflow.
- `activation` enforces the daily AI-credit guardrail for event-triggered runs (manual runs skip it). Only the PAT version validates the `COPILOT_GITHUB_TOKEN` secret.
- The `agent` job reads contents and issues and runs Copilot behind a firewall. Check the value assigned to `COPILOT_GITHUB_TOKEN` in the lock file: `${{ github.token }}` means the built-in token, and `${{ secrets.COPILOT_GITHUB_TOKEN }}` means the PAT. The variable name is the same in both setups.
- The `detection` job is **threat detection**: a second pass that checks what the agent produced before anything is applied. The [threat detection reference](https://github.github.com/gh-aw/reference/threat-detection/) explains it.
- The `safe_outputs` job has `issues: write` and `pull-requests: write`. It needs `detection` to succeed and holds your allow-list of labels. It is the job that applies the agent's labels and comment. The `activation` and `conclusion` jobs also have some write permission for run housekeeping, such as reporting a failed or no-op run. Neither runs the model.
- Every `uses:` line points at a full commit SHA, not a tag, so a moved tag cannot change what runs.

Check what changed, then commit and push everything the steps produced. `gh aw compile` can also create a root `.gitattributes` file that marks lock files as generated: commit it too.

```bash
git status
git add .github .gitattributes
git commit -m "Add the issue analyst workflow"
git fetch origin
git rebase origin/main
git push origin HEAD:main
```

If `git status` shows other changed files you did not expect, read them before you add them. You should see the push succeed and a workflow named **Issue analyst** in the **Actions** tab of your repository.

Run `npm run doctor`. Under **Issue analyst: agentic workflow**, *Issue-analyst workflow authentication* says `GITHUB_TOKEN configured` when the compiled workflow on the default branch uses the built-in token, and *The issue-analyst workflow is compiled* passes. For the fallback, Doctor checks that the secret name exists. Doctor cannot verify billing or token access. The run in Step 5 confirms whether the analyst can use Copilot.

> **Note**
> Until Module 3 you push straight to `main`. Module 3 adds a ruleset that requires a pull request, and from then on workflow changes go through a pull request too.

## Step 5: Seed two issues and watch the analyst

Create two seed issues. One is clear and one is vague. Preview first, then apply:

```bash
npm run seed -- --only blank-title,make-it-nicer
npm run seed -- --apply --only blank-title,make-it-nicer
```

The seed creates the issues without labels. The analyst adds them. You should see two `Created` lines with issue URLs. Note the two issue numbers.

Watch the runs start:

```bash
gh run list --workflow "Issue analyst" --limit 5
```

You should see two runs with the event `issues`, first `queued` or `in_progress`, then `completed`. A run usually takes a few minutes. To follow one in the browser, open the **Actions** tab, select **Issue analyst** and open a run: the jobs appear in the order you saw in the lock file.

When both runs have finished, check the first issue:

```bash
gh issue view <blank-title-issue-number> --json labels --jq '.labels[].name'
gh issue view <blank-title-issue-number> --json comments --jq '.comments[].body'
```

You should see:

- The labels `agent:ready` and `type:bug`.
- One comment with the verdict and type, the request, the acceptance criteria, the likely files, the risks and any questions, in at most 12 lines. It ends with "A person can now assign Copilot to this issue." Below it, gh-aw adds a footer: a *Generated by Issue analyst* line with a link to the run, and hidden lines such as `<!-- gh-aw-workflow-call-id: <owner>/<repo>/issue-analyst -->`.

Then check the vague issue the same way. You should see `agent:needs-info`, a type label, and a comment with specific questions, for example what "nicer" means. There is no `agent:ready` label on it.

> **Note**
> A language model writes the analysis, so the words differ from run to run. Judge the result by its substance. Is the verdict defensible? Are the questions specific? Does the comment keep to the format? If the verdict surprises you, read the comment before you decide the workflow is wrong.

Leave both issues as they are. In [Module 2](../module-2-assign/assign.md) you read the analysis of the `blank-title` issue and assign Copilot to it yourself. The `make-it-nicer` issue waits for answers from a person.

## Check yourself

- Does analysis need a repository secret? Not with `GITHUB_TOKEN`. For the fallback, remove `copilot-requests: write`, set `COPILOT_GITHUB_TOKEN` and recompile.
- Why can the analyst not write to your issue directly? It has `issues: read`. Writes happen in the `safe_outputs` job, only for outputs that match the safe-output rules.
- Why does the lock file exist? GitHub Actions cannot run the Markdown. The lock file is what runs, and the hashes in its header show whether it still matches the Markdown.
- Who assigns Copilot? A person, after reading the analysis. The analyst only labels and comments.
- Which label and comment would you expect on an issue that says only "make it nicer"? `agent:needs-info` and questions.

## Troubleshooting

**The workflow did not start after you opened an issue.**

- Check that the two files are on `main`: `gh workflow list` should show **Issue analyst**. If you only committed locally, push.
- Check that Actions is enabled: **Settings** > **Actions** > **General**.
- Check the roles. The workflow starts only for people with write access. An issue opened by someone without write access does not start it.
- If you created the issue before you pushed the workflow, start the run by hand. This uses AI credits: `gh aw run issue-analyst --raw-field issue_number=<issue-number>`.

**Copilot cannot authenticate with `GITHUB_TOKEN`.**

Check the error in the Actions run, the workflow's `copilot-requests: write` permission and any applicable billing or access policies. If the built-in token cannot make Copilot requests and PATs are allowed, follow the fallback in Step 2. Recompile, push both files and start a new run. Re-running an old run uses its original workflow.

**The PAT run failed in `activation` with an error about `COPILOT_GITHUB_TOKEN`.**

The secret is missing, has another name, has expired or is the wrong kind of token. Create a new fine-grained PAT as in step 2, set the secret again with `gh aw secrets set COPILOT_GITHUB_TOKEN`, then re-run with `gh run rerun <run-id>`. The error text names the cause; read it first. The `gh aw doctor` command also checks your setup.

**The agent job succeeded, but no label or comment appeared.**

If `conclusion` reports `missing_terminal_safe_output`, the run ended without a recognized result. Check `gh aw audit <run-id>` for tool errors. If the analyst has only `read` and `search`, restore `execute`, `"github/*"` and `"safeoutputs/*"` in `.github/agents/issue-analyst.agent.md` as shown in the Module 0 solution. Repeat Step 4, then start a fresh run with `gh aw run issue-analyst --raw-field issue_number=<issue-number>`. Re-running the failed run uses the old commit.

Open the run and read the `detection` and `safe_outputs` jobs. `safe_outputs` runs only when `detection` succeeds, and it applies only what the safe-output rules allow. A label that is not in the `allowed` list is refused, so check the spelling against the list in the workflow. Also make sure the seven workshop labels exist in the repository: `npm run labels`.

**`git push` is rejected because of a missing `workflow` scope.**

Your `gh` login cannot change workflow files. Run `gh auth refresh --scopes workflow` and push again.

**`gh aw compile` reports an error.**

Read the message. The compiler refuses unknown frontmatter fields, and strict mode refuses write permissions on the agent. If you restore the file with `npm run solution -- analyse --apply`, repeat the Step 2 edit for the PAT fallback before compiling.

## Going further

- Read the [engines reference](https://github.github.com/gh-aw/reference/engines/) to see what else the `copilot` engine can do.
- Answer the questions on the `make-it-nicer` issue in a comment. Then remove its verdict label with `gh issue edit <issue-number> --remove-label "agent:needs-info"`, close the issue and reopen it. The `reopened` trigger starts the analyst again. It stops with `noop` while a verdict label is still on the issue, so remove the label first. This run uses AI credits.
- Continue with [Module 2: Assign to Copilot](../module-2-assign/assign.md).
