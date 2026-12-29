# Module 0.1: Set up your repository

In this lesson you create your own copy of the workshop repository and prepare it for the flow. You create it from the template, run the tests, check that Actions and Copilot cloud agent are on, create the labels and GitHub Pages, and read the doctor. It takes about 20 minutes.

You need a GitHub account with Copilot, Node 24, and the GitHub CLI signed in (`gh auth status`). If you skipped the [introduction](../00-introduction.md), read its steps 2 and 3 first, because the repository visibility you choose now decides which features you can use.

## Step 1: Create your repository from the template

Open the template repository in your browser (your facilitator gives you the link) and select **Use this template**, then **Create a new repository**. Choose the owner and a name. Leave **Include all branches** off. Then choose the visibility.

The issue analyst starts with the built-in `GITHUB_TOKEN`. A private repository or personal account alone does not mean you need the [Module 1 PAT fallback](../module-1-analyse/analyse.md). The Module 1 run shows whether Copilot accepts the token.

| Visibility | Issue analyst (agentic workflow, Modules 1, 2) | Weekly report (Copilot automation, Module 5) | Notes |
| --- | --- | --- | --- |
| Public | Yes | Yes (see the note) | Pages and the security features work without a paid plan. |
| Private | Yes | Yes | Pages and the security features on private repositories need a paid plan. |

If your plan does not support Pages on private repositories, choose public only if your organization allows it and the repository will contain only sample content. Otherwise, keep the copy private and skip the Pages deployment exercises.

> **Note**
> The Copilot documentation still lists a private or internal repository as a requirement for automations. In December 2026, shared automations also worked in a public personal repository. If a public repository shows no **Automations** view in the Copilot app, use a private copy for Module 5.

Select **Create repository from template**.

> **Note**
> Whether Pages works on a private repository, and who can open the published site, depends on your plan and your organization's settings. See [Creating a repository from a template](https://docs.github.com/en/repositories/creating-and-managing-repositories/creating-a-repository-from-a-template) for the template steps.

You should see your new repository at `https://github.com/<your-account>/<your-repo>`, with the folders `site`, `tests`, `docs`, `solutions` and `scripts`.

## Step 2: Clone it and run the tests

If you cloned your copy for the Copilot app quick start, use that checkout. Otherwise clone it now. Shipboard has no npm dependencies, so you do not run `npm ci` or `npm install`.

```bash
gh repo clone <your-account>/<your-repo>
cd <your-repo>
node --version
npm test
```

`node --version` must print `v24` or higher. The version is pinned in `.nvmrc`.

You should see a check mark for every test and a summary with `fail 0`.

If you're using the Copilot app, keep the Agentic SDLC canvas beside chat. **Resume workshop** takes you to the first step you haven't marked complete. Run Doctor once you've signed in to `gh`; checks listed under **Expected later** are not blockers for the current step.

## Step 3: Check that Actions and Copilot cloud agent are on

Both must be on for the flow to work.

1. Open your repository on GitHub and select the **Actions** tab. If GitHub asks you to enable workflows, enable them. In an organization, **Settings > Actions > General** shows whether the organization allows actions.
2. Check that Copilot cloud agent is enabled for the repository. Open the Copilot area of the repository settings. If an organization owns the repository, ask an owner to check the organization's Copilot settings: the **Copilot in the cloud** policy must be enabled, and its **Repository access** must include your repository. See [Managing Copilot in the cloud for your organization](https://docs.github.com/en/copilot/how-tos/administer-copilot/manage-for-organization/manage-copilot-in-the-cloud).

You should see the workflows `CI` and `Deploy` in the list on the left of the **Actions** tab, and no policy that blocks Copilot cloud agent. Step 6 checks the second part again with the doctor.

**Require approval for workflow runs** controls what happens when Copilot pushes to a pull request. It does not change who can approve or merge the pull request.

- **On (default):** a person with write access reviews the diff and selects **Approve and run workflows** before CI starts.
- **Off:** workflows can run automatically. Unreviewed code may have access to Actions secrets or write permissions.

Either setting works for the workshop. A repository administrator can [change the policy](https://docs.github.com/en/copilot/how-tos/use-copilot-agents/cloud-agent/configuring-agent-settings#allowing-github-actions-workflows-to-run-automatically-when-copilot-pushes) under **Settings > Copilot > Cloud agent > Policies**. Setup only reads it.

## Step 4: Create the labels and GitHub Pages

Run setup from your own workshop repository, not the source template. If you are skipping Pages, use `--only labels` for both the preview and apply commands below.

Before enabling Pages, confirm who may see the site. [GitHub Pages sites can be public even for private repositories](https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site#creating-your-site). Use only sample content and an approved publishing destination.

The setup script does the repository work for you. It is a dry run by default, so run it first and read what it plans to do. You need admin rights on the repository.

```bash
npm run setup -- --only labels,pages
```

The dry run previews the changes and the policy check without contacting GitHub:

```text
Labels (7): agent:ready, agent:needs-info, agent:blocked, type:bug, type:feature, type:docs, type:question
GitHub Pages: build and deploy from GitHub Actions (environment github-pages)
Copilot workflow approval: read-only check on --apply
```

Now apply it:

```bash
npm run setup -- --apply --only labels,pages
```

> **Note**
> This lesson creates only the labels and Pages. The branch ruleset comes in Module 3. Until then, nothing stops you from pushing straight to `main`.

You should see **Copilot workflow approval** followed by `Required` or `Not required`. If setup says `Could not check`, ask an administrator to check the setting in Step 3. This warning does not block setup.

## Step 5: Check the Pages settings

In your repository, open **Settings > Pages**. Under **Build and deployment**, the **Source** must be **GitHub Actions**. The deploy workflow publishes to the `github-pages` environment. Open **Settings > Environments** to look for it.

> **Note**
> GitHub can create the `github-pages` environment when Pages is set to GitHub Actions or when the first deploy runs. If you do not see it yet, you will see it after the first deploy in the next lesson. You can add a required reviewer to the environment later. See [Configuring a publishing source for your GitHub Pages site](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).

You should see **Source: GitHub Actions** on the Pages settings page.

## Step 6: Run the doctor and read it

The doctor checks your repository and prints a fix for each problem. It only reads.

```bash
npm run doctor
```

Each line starts with a mark: `[ ok ]`, `[warn]`, `[FAIL]` or `[info]`. A `fix:` line under a check tells you what to do. Some checks fail now because you have not done those lessons yet. That is expected:

| Check | Now | You fix it in |
| --- | --- | --- |
| GitHub CLI is signed in, Repository and visibility, GitHub Actions is enabled | `[ ok ]` | This lesson |
| CI and deploy workflows, GitHub Pages, Workshop labels | `[ ok ]` | This lesson |
| Copilot cloud agent can be assigned | `[ ok ]` | Step 3 of this lesson, if not |
| Copilot workflow approval | `[info]` or `[warn]` if unreadable | See Step 3. This check does not affect readiness. |
| Copilot instructions, The issue-analyst agent file | `[FAIL]` | [Module 0.3](03-context.md) |
| Branch ruleset, Copilot code review runs automatically | `[FAIL]` | [Module 3](../module-3-review/review.md) |
| Issue-analyst workflow authentication, The issue-analyst workflow is compiled | `[FAIL]` or `[warn]` | [Module 1](../module-1-analyse/analyse.md) |
| The weekly report automation is enabled and grouped | `[FAIL]` or `[warn]` | [Module 5](../module-5-operate/operate.md) |

You should see `[ ok ]` for the first three rows of the table, and a final summary line in the form `N ok, N to look at, N to fix`. **Repository and visibility** passes in a public or a private repository.

## Check yourself

- Which features in this lesson need a paid plan on a private repository?
- What does the dry run of `npm run setup` print, and why do you read it before `--apply`?
- Which setting decides how the site is published to Pages?

## Troubleshooting

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| `gh: command not found` | The GitHub CLI is not installed. | Install `gh`, open a new terminal and run `gh auth login`. |
| The doctor says the CLI is not signed in | No active `gh` login. | Run `gh auth login`, then `gh auth status`. |
| `npm test` does not start, or fails at once | Your Node version is too old. | Install Node 24 (see `.nvmrc`) and run `node --version`. |
| `npm run setup -- --apply` fails on Pages with a plan message | Pages on a private repository needs a paid plan. | Make the repository public, upgrade the plan, or do the labs that do not deploy. |
| `npm run setup -- --apply` fails with a permission error | You are not an admin of the repository. | Ask an owner or admin to run it, or to give you admin rights. |
| The doctor says Copilot cannot be assigned | Copilot cloud agent is off for the repository, the organization or your plan. | Enable it in the Copilot settings of the repository and the organization. |
| The `Actions` tab shows no workflows | Actions is disabled, or the template files did not copy. | Enable Actions in **Settings > Actions > General** and check that `.github/workflows` exists. |
| You cannot find the `github-pages` environment | The first deploy has not run yet. | Finish [Module 0.2](02-baseline-deploy.md) and look again. |
