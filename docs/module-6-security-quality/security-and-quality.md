# Module 6: Security and quality with GitHub Advanced Security (optional)

Your flow ships code fast, so you also want to catch bad code early. In this optional lesson you turn on GitHub's security and quality tools for Shipboard: code scanning with Copilot Autofix, AI Scan, secret protection, Dependabot, dependency review and GitHub Code Quality. Then you hand one finding to Copilot cloud agent and ship the fix with the flow you already know.

Nothing here is required for the rest of the workshop. Every step lists its prerequisites and tells you how to turn the feature off. A finding feeds the same flow: it can become an issue that the analyst reads, or you can assign it to Copilot directly (Step 6).

You need: the repository from the earlier modules, admin rights on it, `git` and `gh` signed in, and the prerequisites in the table. About 60 minutes.

| Feature | Public repository | Private or internal repository |
| --- | --- | --- |
| Code scanning (CodeQL default setup) and Copilot Autofix | Free | Organization on GitHub Team or Enterprise, with GitHub Code Security |
| AI Scan for repositories (public preview) | Available | Organization-owned only, with GitHub Code Security or GitHub Advanced Security. Not available for private repositories on a personal account |
| Secret scanning alerts and push protection | Free for repositories you own | Organization on GitHub Team or Enterprise, with GitHub Secret Protection |
| Custom patterns for secret scanning (Step 3, Part B) | Organization-owned only, on GitHub Team or Enterprise with GitHub Secret Protection enabled. Not available on a personal account or a free organization, even for a public repository | Same |
| Secret Protection AI Scan in Copilot code review | Needs access to Copilot code review | Same |
| Dependabot alerts and updates | Available | Available |
| Dependency graph and dependency review action | Free | Dependency review needs GitHub Code Security (organization on GitHub Team or Enterprise) |
| GitHub Code Quality | Organization-owned repositories only. Public ones need no paid plan | Organization-owned only, on GitHub Team or Enterprise Cloud with active billing |

GitHub Code Security and GitHub Secret Protection can be bought only on GitHub Team or GitHub Enterprise plans. A private repository on a personal account, even with GitHub Pro, cannot use the features that need them. Read those steps and skip the clicks, or use a public repository. Custom patterns are the exception: a public repository does not get them either.

> **Warning**
> AI Scan, agentic autofix, Secret Protection AI Scan, the dependency vulnerability and license compliance scans of Copilot code review, and the Code Quality AI features use AI credits, and most scans use GitHub Actions minutes. Before you start, set a budget with a hard stop in your billing settings. See [Viewing and managing GitHub Code Quality costs](https://docs.github.com/en/code-security/how-tos/maintain-quality-code/view-and-manage-cost) for where usage appears and how to cap it. This lesson gives no prices: your plan decides them, so read the billing pages linked in each step.

> **Note**
> Plans change. Where a step depends on your plan or account type, it says so and tells you where to check. If a setting is missing in your repository, the cause is almost always plan, account type or a policy set by an organization owner.

## Step 1: Code scanning and Copilot Autofix (6.1)

Turn on CodeQL, add one vulnerable line on a throwaway branch, and see the alert and the Autofix suggestion on the pull request.

> **Note**
> Prerequisites: GitHub Actions is enabled, and the repository is public or has GitHub Code Security. Default setup covers JavaScript/TypeScript and GitHub Actions workflows, which is what Shipboard uses. Copilot Autofix is on by default for CodeQL alerts, needs no Copilot subscription and covers a subset of queries. Read [Configuring default setup for code scanning](https://docs.github.com/en/code-security/how-tos/find-and-fix-code-vulnerabilities/configure-code-scanning/configure-code-scanning) and [About autofix for code scanning](https://docs.github.com/en/code-security/concepts/code-scanning/autofix-for-code-scanning).

1. Open the repository **Settings**. In the sidebar, expand **Security and quality** and click **Advanced Security**.
2. In the "Code Security" section, to the right of "CodeQL analysis", click **Set up**, then click **Default**.
3. Optionally click **Edit** to see the languages and the query suite. Then click **Enable CodeQL**.
4. Open the **Security and quality** tab of the repository (use the **...** dropdown if the tab is hidden) and click **Code scanning** in its sidebar. Shipboard probably has no alerts yet.
5. Create the branch and add the vulnerable lines above the final `render();` call in `site/app.js`:

```bash
git switch -c demo/xss-from-hash
```

```javascript
// Demo only. Never merge. CodeQL query js/xss reports this.
const note = decodeURIComponent(window.location.hash.slice(1));
if (note) summaryEl.innerHTML = note;
```

6. Commit, push and open the pull request. The title says what it is:

```bash
git add site/app.js
git commit -m "Demo: show URL hash as HTML (do not merge)"
git push -u origin demo/xss-from-hash
gh pr create --title "DO NOT MERGE: demo for code scanning" --body "Throwaway pull request for Module 6."
```

7. On the pull request, wait for the **Code scanning results** check. The CodeQL analysis runs as a separate check, for example **Analyze (javascript-typescript)**. The results check fails, because the alert has a high severity.
8. Open the **Files changed** tab. Find the annotation on the `innerHTML` line. The query is `js/xss`, "Client-side cross-site scripting": text from `location.hash` reaches `innerHTML`. `js/xss` is in the default query suite and is one of the queries Copilot Autofix covers.
9. Below the alert, read the Copilot Autofix suggestion. Open the dropdown menu on the suggestion and select **View autofix patch** to read the patch. **Edit** shows the editing options. Then either commit the suggestion to the branch, which closes the alert after the next analysis, or click **Dismiss suggestion**.

You should see the failing **Code scanning results** check, an annotation naming "Client-side cross-site scripting", and an Autofix suggestion that stops treating the hash as HTML. Autofix does not cover every query. If you see an alert without a suggestion, that is normal.

> **Warning**
> Never merge this pull request. It exists only to produce an alert.

Undo: close the pull request without merging and delete the branch.

```bash
git switch --detach origin/main
gh pr close demo/xss-from-hash --delete-branch
```

To turn CodeQL off, go back to **Settings** > **Security and quality** > **Advanced Security**, open the menu next to "CodeQL analysis" and choose **Disable CodeQL** (the label may differ in your version of GitHub).

## Step 2: AI Scan for repositories (6.2)

AI Scan reads the default branch with AI, in any language, and reports what it finds as code scanning alerts. It runs apart from CodeQL.

> **Note**
> AI Scan for repositories is in public preview and can change. It is available for public repositories (personal or organization account) and for private or internal repositories owned by an organization with GitHub Code Security or GitHub Advanced Security. It is not available for private repositories on a personal account. It needs no Copilot license. It uses Code Security AI credits and GitHub Actions minutes on GitHub-hosted runners. Included credits are used first. If a hard budget leaves no credits, a scan produces no findings. Organization owners and security managers enable it for eligible repositories, and the repositories inherit the organization setting. Repository admins can opt out, but cannot opt in when the organization setting is off. See [About AI Scan](https://docs.github.com/en/code-security/concepts/code-scanning/ai-scan) and [AI Scan for a repository's backlog](https://docs.github.com/en/code-security/concepts/code-scanning/ai-scan-for-repositories).

1. Open **Settings** > **Security and quality** > **Advanced Security**. In the "Code Security" section, find **AI Scan for repositories**. An organization repository inherits the organization setting, and you can only turn it off here. For a public repository on a personal account, turn it on here.
2. If you cannot find the toggle for your account type, check the page again after reading the note above, or ask the owner of the organization. You can also set it with the REST API. It returns 403 if the repository is archived or GitHub Advanced Security is not enabled for it, and 422 if validation fails, for example when an enterprise policy or a disabled organization setting blocks it:

```bash
gh api -X PATCH repos/<your-account>/<your-repo>/code-scanning/ai-scan -f repository_scan=enabled
```

3. Open the **Security and quality** tab > **Code scanning**. In the top-right corner, open the **AI Scan** dropdown and click **Start scan**. You need write access, and you cannot start a scan while another one runs. The dropdown shows the status.
4. When the scan ends, filter the alert list by the **AI Scan** tool. Open an alert. Read where it is, why the model thinks it matters, and any suggested fix. Dismiss alerts that are wrong, with a reason.
5. Optional: set a weekly scan. Under **Settings** > **Security and quality** > **Advanced Security** > "Code Security", below "AI Scan for repositories", turn on **Weekly scan**. It is off by default and needs admin or security manager rights. The first run starts at a random time within seven days, then repeats at the same day and time each week. It never starts between 00:00 and 03:00 UTC. Every run uses credits and minutes.

You should see the scan finish, and a list of alerts from the **AI Scan** tool, or an empty list if the model finds nothing worth reporting in Shipboard. Merging a fix does not start a scan. An alert closes on its own only if the fix changes the exact line.

Undo: turn **Weekly scan** off first, then turn **AI Scan for repositories** off in the same place. With the API, use `-f repository_scan=disabled` and `-f scheduled_repository_scan=disabled`.

## Step 3: Secret protection (6.3)

Turn on secret scanning and push protection, see a push blocked (organization repositories with Secret Protection only), then add Secret Protection AI Scan to Copilot code review.

> **Note**
> Secret scanning alerts for users work on any free public repository you own. For private repositories you need GitHub Secret Protection, which enables secret scanning alerts for users and is available to organizations on GitHub Team or Enterprise. Custom patterns, which Part B uses, are available only for organization-owned repositories on GitHub Team or GitHub Enterprise with GitHub Secret Protection enabled. A public repository is not enough: on a personal account or a free organization, read Part B, skip its clicks and go on to Part C. The AI-detected secrets features in public preview are available only for repositories owned by an organization or enterprise with Secret Protection. See [Enabling secret scanning for your repository](https://docs.github.com/en/code-security/how-tos/secure-your-secrets/detect-secret-leaks/enable-secret-scanning), [Enabling push protection for your repository](https://docs.github.com/en/code-security/how-tos/secure-your-secrets/prevent-future-leaks/enable-push-protection) and [Defining custom patterns for secret scanning](https://docs.github.com/en/code-security/how-tos/secure-your-secrets/customize-leak-detection/define-custom-patterns).

Part A: turn it on.

1. Open **Settings** > **Security and quality** > **Advanced Security**.
2. To the right of "Secret Protection", click **Enable**. Read the impact, then click **Enable Secret Protection**.
3. In the "Secret Protection" section, to the right of "Push protection", click **Enable**.

Part B: see push protection block a push. This part needs custom patterns, so it works only in an organization-owned repository on GitHub Team or Enterprise with GitHub Secret Protection enabled. In any other repository, public or private, the **Custom patterns** row is missing: read this part and go on to Part C. The docs give no official fake secret that push protection blocks, and you must never use a real one. So you define a custom pattern for a clearly fake token. The official guide is [Define custom patterns](https://docs.github.com/en/code-security/how-tos/secure-your-secrets/customize-leak-detection/define-custom-patterns).

1. In the "Secret Protection" section, to the right of "Custom patterns", click **New pattern**.
2. Set "Pattern name" to `Workshop demo token`. Set "Secret format" to this regular expression: `WORKSHOPDEMO[A-Z0-9]{16}`. In the test string field, enter `WORKSHOPDEMO0000000000000000`.
3. Click **Save and dry run**, check the result, then click **Publish pattern**.
4. After you publish, click **Enable** to turn on push protection for the pattern. The button appears only after a successful dry run and publish.
5. Create a branch and a file with the fake token. Use an editor to create `demo-secret.txt` with one line, `token=WORKSHOPDEMO0000000000000000`. Then push it:

```bash
git switch -c demo/fake-secret
git add demo-secret.txt
git commit -m "Demo: fake token for push protection"
git push -u origin demo/fake-secret
```

The push is rejected, and the output names the secret, the commit and the file. Do not bypass it. The secret never left your computer, so throw the branch away:

```bash
git switch --detach origin/main
git branch -D demo/fake-secret
```

Then open the pattern in the **Custom patterns** list and delete it. Push protection offers a bypass link with the reasons **It's used in tests**, **It's a false positive** and **I'll fix it later**. After a bypass you must push again within 3 hours. Do not use it here.

Part C: Secret Protection AI Scan in Copilot code review. It checks added lines in a pull request for passwords and credentials, including generic ones that no pattern matches.

> **Note**
> This setting is opt-in and off by default. It uses Secret Protection AI credits, and you need access to Copilot code review. It runs at every review effort level (Lite, Balanced, Max and Adaptive). Findings are not guaranteed. For what it detects and how it is billed, see the Secret Protection AI Scan section of [Agentic code review](https://docs.github.com/en/copilot/concepts/agent-capabilities/agent-powered-workflows-and-operations/code-review#secret-protection-ai-scan), and [Configuring code review by GitHub Copilot](https://docs.github.com/en/copilot/how-tos/copilot-on-github/set-up-copilot/configure-code-review).

1. Open **Settings**. In the sidebar, under "Code, planning, and automation", click **Copilot**, then **Code review**.
2. Under "Security", turn on **Secret Protection AI Scan**. An organization can set this as a default for all its repositories, and a repository admin can override it.
3. Create a branch and add a clearly fake password above the final `render();` call in `site/app.js`:

```bash
git switch -c demo/hardcoded-password
```

```javascript
// Demo only. Never merge. A fake password written in code.
const adminPassword = 'demo-not-a-real-password-1';
```

4. Commit, push and open a pull request titled `DO NOT MERGE: demo for secret scan`. If push protection blocks this push, you are seeing Part B again. Do not bypass it: change the line to something that does not look like a credential and skip to the next step.
5. On the pull request, open **Reviewers** and select Copilot (skip this if your ruleset already requests a review automatically).

You should see a Copilot review comment on the password line, saying a credential is written in code. If you could do Part B, you should also have seen the blocked push. In Part A, the Advanced Security page shows Secret Protection and Push protection as enabled.

Undo: close the pull request and delete the branch:

```bash
git switch --detach origin/main
gh pr close demo/hardcoded-password --delete-branch
```

Then turn **Secret Protection AI Scan** off in **Settings** > **Copilot** > **Code review**. Turn push protection off in **Settings** > **Security and quality** > **Advanced Security**.

## Step 4: Dependencies (6.4)

Enable the dependency graph and Dependabot, then add version updates and a dependency review workflow from the solution lab.

> **Note**
> Dependabot alerts work for public, private and internal repositories. Dependency review needs the dependency graph, is free for public repositories, and needs GitHub Code Security for private ones. Shipboard has no npm dependencies, so there is nothing to alert on yet and the dependency review check passes. This step still teaches the setup, and Dependabot version updates have something real to do: they keep the actions pinned in `ci.yml` and `deploy.yml` up to date. See the guides on [Dependabot alerts](https://docs.github.com/en/code-security/how-tos/secure-your-supply-chain/secure-your-dependencies/configure-dependabot-alerts), [Configuring Dependabot security updates](https://docs.github.com/en/code-security/how-tos/secure-your-supply-chain/secure-your-dependencies/configure-security-updates) and the [dependency review action](https://docs.github.com/en/code-security/how-tos/secure-your-supply-chain/manage-your-dependency-security/configure-dependency-review-action).

1. Open **Settings** > **Security and quality** > **Advanced Security**. To the right of "Dependency Graph", click **Enable**. Do the same for "Dependabot alerts" and "Dependabot security updates".
2. Look at the lab files. A dry run changes nothing:

```bash
npm run solution -- security
```

3. Copy them into your repository:

```bash
npm run solution -- security --apply
```

`.github/dependabot.yml` turns on Dependabot version updates. It uses only the `github-actions` ecosystem, because Shipboard has no npm dependencies, so the `npm` ecosystem would have nothing to update. `directory: "/"` covers `.github/workflows`:

```yaml
version: 2
updates:
  - package-ecosystem: "github-actions"
    directory: "/"
    schedule:
      interval: "weekly"
```

`.github/workflows/dependency-review.yml` runs the official action on every pull request. It has read-only permissions. By default the action fails the check when a pull request adds a vulnerable dependency:

```yaml
name: Dependency Review

on:
  pull_request:

permissions:
  contents: read

jobs:
  dependency-review:
    runs-on: ubuntu-latest
    steps:
      - name: Check out the repository
        uses: actions/checkout@v6
      - name: Review dependency changes
        uses: actions/dependency-review-action@v5
```

> **Note**
> `v5` is the current major version of the action as of this writing (see [actions/dependency-review-action](https://github.com/actions/dependency-review-action)); the docs page may still show `v4`, which also works. A failed check blocks a merge only if someone makes it a required status check.

4. Open a pull request with the two files:

```bash
git switch -c add-dependency-checks
git add .github/dependabot.yml .github/workflows/dependency-review.yml
git commit -m "Add Dependabot version updates and dependency review"
git push -u origin add-dependency-checks
gh pr create --fill
```

5. On the pull request, wait for the **Dependency Review** check (job `dependency-review`). Review it with Module 3 if you like, then merge.
6. After the merge, open **Insights** > **Dependency graph** > **Dependabot**, and to the right of the manifest file click **Recent update jobs**. Dependabot checks the Actions versions in `ci.yml` and `deploy.yml`, such as `actions/checkout` and `actions/setup-node`. If it opens update pull requests, review them and merge only after `test` passes. A successful update job can also report that no updates are available.
7. Optional: Copilot code review can also scan dependencies. In **Settings** > **Copilot** > **Code review**, under "Security", turn on **Dependency vulnerabilities** and **License compliance**. Both are off by default. They check changes to manifests such as `package.json`, report as review comments, and skip lockfile-only changes. These scans add to the AI credits a review uses. Shipboard has no manifest dependencies, so you will not see them act.

You should see the **Dependency Review** check pass on your pull request, the **Dependabot** tab list `github-actions`, and, soon after, Dependabot pull requests that bump action versions.

Undo: delete the two files and turn off the toggles in **Advanced Security**. Close any open Dependabot pull requests.

## Step 5: GitHub Code Quality (6.5)

Code Quality finds reliability and maintainability problems with CodeQL rules and AI, suggests Copilot fixes, and tracks test coverage.

> **Warning**
> Code Quality works only for repositories owned by an organization. Repositories on a personal account, public or private, cannot enable it. If your repository is personal, read this step and skip the clicks, or use a repository in a free organization.

> **Note**
> Prerequisites: an organization-owned repository; an enterprise owner has allowed Code Quality, if the organization is in an enterprise; GitHub Actions is enabled; private and internal repositories are on GitHub Team or Enterprise Cloud with active billing. Public organization repositories need no paid plan. Rule-based analysis supports C#, Go, Java, JavaScript, Python, Ruby and TypeScript. Billing has three parts: a license for active committers, AI credits for fixes and AI findings, and Actions minutes (except on self-hosted runners). Bulk **Assign to Copilot** on standard findings needs no Copilot license, but assigning **AI findings** to Copilot cloud agent and using `@Copilot` in a pull request comment do. AI credit billing checks apply even to public repositories: if billing blocks AI use, **AI findings** and **Assign to Copilot** are unavailable. See [Enabling GitHub Code Quality](https://docs.github.com/en/code-security/how-tos/maintain-quality-code/enable-code-quality) and [GitHub Code Quality billing](https://docs.github.com/en/billing/concepts/product-billing/github-code-quality).

1. Open **Settings**. In the sidebar, click **Code quality** (it sits under the "Security" group, which some docs pages call "Security and quality"). Click **Enable code quality**.
2. Review "Languages" and "Runner type", then click **Save changes**. An initial CodeQL scan runs on the default branch.
3. On a new branch `demo/code-quality`, add an unreachable statement in `site/app.js`, above the final `render();` call. The JavaScript rule "Unreachable statement" has category Reliability and severity Warning:

```javascript
// Demo only. Never merge. Code Quality reports the unreachable line.
function demoUnreachable() {
  return 1;
  summaryEl.textContent = '';
}
```

4. Commit, push and open a pull request titled `DO NOT MERGE: demo for code quality`.
5. On the **Files changed** tab, find the inline comment from `github-code-quality[bot]`. It carries a severity label: **Error**, **Warning** or **Note**. The check is named "CodeQL - Code Quality". Where a fix exists, click **Commit suggestion**, or **Add suggestion to batch** to collect several. Otherwise click **Dismiss finding**. To delegate, comment `@Copilot` (needs a Copilot license).
6. Read the findings for the default branch: open the **Security and quality** tab and expand **Code quality**. **Standard findings** lists CodeQL results grouped by rule. You can filter, for example `is:open category:reliability severity:error`, and use **Assign to Copilot** (it uses AI credits).
7. Optional: for **AI findings** (public preview), go to **Settings** > **Code quality** and turn on **AI findings**. They come from AI analysis of recently changed files after pushes to the default branch: up to 5 findings per file in up to 5 files. The page is off by default because it spends AI credits, and it stays empty until code changes on the default branch.
8. Set up code coverage with an agent. Open **Settings** > **Code quality**. In the "Code coverage analysis" section, open the **Setup** dropdown and click **Generate workflow with AI**. It needs Code Quality enabled and an existing test suite (Shipboard has `npm test`), and it has no extra cost.
9. The agent opens a pull request with a checklist. Its first commit has no code changes, so wait a few minutes and refresh. Click **Review pull request**, read what it added, and merge it if the workflow runs and the coverage upload works. Follow its session in the **Tasks** tab. Coverage then shows as a comment on pull requests and in the repository's coverage overview (public preview). See [Setting up code coverage for your repository](https://docs.github.com/en/code-security/how-tos/maintain-quality-code/set-up-code-coverage).

> **Note**
> Shipboard has no dependencies and no coverage tool. The agent may add configuration or a package to produce a Cobertura report. Review that choice with the same care as any pull request (Module 3), and ask the agent in a comment to keep Shipboard free of dependencies if that matters to you.

10. Optional: add thresholds. Open **Settings** > **Rulesets** > **Rulesets**, create a new branch ruleset and open "Branch rules". Turn on **Require code quality results** and pick a "Severity" (Errors, Warnings and higher, Notes and higher, or All). In public preview, **Restrict code coverage** adds **Minimum line coverage percentage** and **Maximum line coverage drop**; make each coverage upload check a required status check. Set "Enforcement status" to **Evaluate** first. AI findings cannot be a threshold. See the guides on [pull request thresholds](https://docs.github.com/en/code-security/how-tos/maintain-quality-code/set-pr-thresholds) and [restricting code coverage](https://docs.github.com/en/code-security/how-tos/maintain-quality-code/restrict-code-coverage).

> **Warning**
> A code quality rule blocks every pull request if its check does not run, and it also blocks direct pushes to the branches it targets. Create a separate ruleset, do not edit the one from Module 3, keep it in **Evaluate** mode, and delete it after the lesson.

You should see a `github-code-quality[bot]` comment with a severity on your demo pull request, a **Code quality** page with findings, and a coverage workflow pull request from the agent.

Undo: close the demo pull request and delete the branch. To turn Code Quality off, open **Settings** > **Code quality** and switch "Code Quality analysis" from **On** to **Off**; license charges can continue for a period. Turn **AI findings** off the same way and delete any ruleset you made.

## Step 6: Close the loop (6.6)

Take one real finding and send it through the flow: to Copilot cloud agent, then review and deploy.

> **Note**
> The demo pull requests from Steps 1, 3 and 5 are never merged, so their alerts do not exist on the default branch. Use a finding that does: an AI Scan alert (Step 2), a CodeQL alert on `main`, or a Code Quality finding (Step 5). Copilot cloud agent needs the Copilot access you set up in the earlier modules. Agentic autofix for code scanning needs no Copilot license, uses Code Security AI credits and Actions minutes, and works only on alerts on the default branch. See [Managing access to agentic autofix for code scanning](https://docs.github.com/en/code-security/how-tos/manage-security-alerts/manage-code-scanning-alerts/managing-access-to-agentic-autofix-for-code-scanning).

Pick the way that matches your finding.

- **Code scanning alert, straight to Copilot.** First turn on **Agentic Autofix** in **Settings** > **Security and quality** > **Advanced Security** > "Code Security". For an organization repository, an organization owner or security manager turns it on in the organization settings, under Advanced Security, **Global settings**, "Code scanning". Then open **Security and quality** > **Code scanning**, click an alert, and under "Assignees" click **Assign to Copilot**.
- **Code Quality finding.** Open **Security and quality** > **Code quality** > **Standard findings**, select the finding, and click **Assign to Copilot**. For **AI findings**, select the files to include in the fix, then click **Assign to Copilot**; this needs a Copilot license.
- **Through the flow.** Open an alert, click **Tracking** on the right, and choose **Create issue** (public preview). Choose this repository and click **Create**. Add a line saying what done looks like, because the analyst never invents acceptance criteria. The issue starts the same flow as any other: the analyst reads it and labels it `agent:ready` or `agent:needs-info`; then you assign Copilot under **Assignees** > **Copilot**. See [Linking code scanning alerts to GitHub issues](https://docs.github.com/en/code-security/how-tos/manage-security-alerts/manage-code-scanning-alerts/track-alerts-in-issues).

Then finish the loop:

1. Wait for Copilot to open a pull request. It usually appears within minutes, authored by Copilot, with a session log. You can ask for changes by mentioning Copilot in a pull request comment.
2. Review it as in [Module 3, review with a ruleset and a human](../module-3-review/review.md): read the checks, weigh the Copilot code review, and have a person approve. The person who asked Copilot cannot approve the pull request, so use a pair or the solo fallback from Module 3.
3. Merge and deploy as in [Module 4, merge and deploy](../module-4-merge-deploy/merge-and-deploy.md).

You should see a pull request from Copilot that fixes the finding, then the footer version change after the deploy. After the merge, the next analysis closes the alert if the finding is gone. A merge does not start an AI Scan, so run one yourself if you want to check.

Undo: close the Copilot pull request and delete its `copilot/` branch, and close the issue if you made one.

## Check yourself

- Name the query that reported the Step 1 alert and the source and the sink it follows. (`js/xss`: from `location.hash` to `innerHTML`.)
- Which two things does AI Scan use that cost money? (AI credits and GitHub Actions minutes.)
- Why did you use a custom pattern for the push protection demo, and why can a public repository on a personal account not run it? (There is no official fake secret that push protection blocks, and you never use a real one. Custom patterns need an organization-owned repository on GitHub Team or Enterprise with Secret Protection.)
- Why does `dependabot.yml` use only `github-actions`? (Shipboard has no npm dependencies.)
- Can a repository on a personal account enable Code Quality? (No: it needs an organization-owned repository.)
- Which alerts can Copilot fix with **Assign to Copilot** from the alert page? (Alerts on the default branch.)

## Troubleshooting

- **There is no Security and quality tab or sidebar group.** Open the **...** dropdown on the repository tabs. Some pages call the group **Security** or **Code security**. A private repository without GitHub Code Security or Secret Protection hides some settings, and a private repository on a personal account cannot get them.
- **No alert on the demo pull request.** Wait for the CodeQL check to finish and open the **Actions** tab if it is not there. Check that default setup is enabled and includes JavaScript/TypeScript. Confirm that the line is above the final `render();` call.
- **No Autofix suggestion.** Autofix covers a subset of queries, and some alerts get no suggestion. This is not an error.
- **AI Scan toggle is missing, or the API returns 403 or 422.** 403 means the repository is archived or GitHub Advanced Security is not enabled for it. 422 means validation failed, for example because an enterprise policy or a disabled organization setting blocks it. Ask the organization owner.
- **AI Scan finds nothing.** It scans only the default branch. A hard budget with no AI credits left produces no findings. The first scan of a small repository may truly find nothing.
- **There is no Custom patterns row under Secret Protection.** Custom patterns need an organization-owned repository on GitHub Team or Enterprise with GitHub Secret Protection enabled. A public repository on a personal account or a free organization does not have them. Skip Part B of Step 3 and do Part C.
- **The push of the fake token was not blocked.** Check that the pattern is published and push protection is enabled for it (**Enable** appears after a successful dry run and publish). Wait a few minutes, then try again.
- **Copilot did not comment on the password.** The setting may be off, you may not have Copilot code review access, or the model did not flag it. Results are not guaranteed.
- **The Dependency Review check fails with an error about the dependency graph.** Enable the dependency graph, and for a private repository confirm GitHub Code Security. A 403 does not always mean the graph is off.
- **Dependabot opens no pull request.** It opens one only when a newer version exists. Check the job log at **Insights** > **Dependency graph** > **Dependabot**.
- **The Code quality page or settings are missing.** The repository is probably on a personal account, or an enterprise owner has not allowed Code Quality.
- **The coverage pull request shows 0 changed files.** Wait a few minutes and refresh. If the agent stops (no tests found, or it cannot run the build), read its session in the **Tasks** tab. The pull request may need another round: mention Copilot in a comment.
- **Every pull request is blocked after you made a ruleset.** The required check does not run. Set the ruleset to **Evaluate** or delete it.

## Going further

- Change what CodeQL scans with advanced setup: [Configuring advanced setup for code scanning](https://docs.github.com/en/code-security/how-tos/find-and-fix-code-vulnerabilities/configure-code-scanning/configuring-advanced-setup-for-code-scanning).
- Scan pull requests with AI too: [AI Scan for pull requests](https://docs.github.com/en/code-security/concepts/code-scanning/ai-powered-security-detections).
- Read how to triage Code Quality findings and keep a healthy score: [Preventing code quality issues from reaching your default branch](https://docs.github.com/en/code-security/tutorials/improve-code-quality/catch-issues-before-merge).
- Keep actions current: [Keeping your actions up to date with Dependabot](https://docs.github.com/en/code-security/how-tos/secure-your-supply-chain/secure-your-dependencies/auto-update-actions).
- Watch cost: [Viewing and managing GitHub Code Quality costs](https://docs.github.com/en/code-security/how-tos/maintain-quality-code/view-and-manage-cost), and use the Billing and licensing pages of your account or organization to set budgets.
