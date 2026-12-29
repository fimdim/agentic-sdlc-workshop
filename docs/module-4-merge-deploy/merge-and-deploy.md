# Module 4: Merge and deploy

The pull request is approved. Now you merge it and watch the change reach the live site. The `Deploy` workflow tests the code, stamps the commit into the page, publishes `site/` to GitHub Pages, and (in a public repository) checks that the live site runs the commit that was just merged.

You then prove it with your own eyes: the footer of the page shows the short commit id of what is live. You practice the way back too, which is a revert pull request, and you read the timestamps of the whole flow to get its cycle time.

You need: an approved pull request from Module 3 (or an approved pull request of your partner), GitHub Pages set to deploy from GitHub Actions (the doctor check `pages`), and `gh` signed in. About 25 minutes.

> **Note**
> This workshop skips the `smoke test` job for private repositories. Check the site by hand in Step 3. Run `npm run doctor`. If `pages` or `ci` fails, fix that first with [Module 0, baseline deploy](../module-0-foundation/02-baseline-deploy.md).

## Step 1: Merge the approved pull request

Open the pull request and read the merge box once more. You want a green `test`, an approval that came after the last commit, and no open conversation.

GitHub offers up to three merge methods, depending on what the repository allows: a merge commit, **Squash and merge**, and **Rebase and merge**. For this workshop use **Squash and merge**. It puts the whole pull request on `main` as one commit, which makes the rollback in Step 5 simple. If you do not see it, your repository allows other methods only: use the one offered and note which it was, because Step 5 depends on it.

Merge from the page, or from the terminal:

```bash
git switch --detach
gh pr merge <pr-number> --squash --delete-branch
```

Replace `<pr-number>` with the number of the pull request. The first command leaves the branch you are on, for example the one `gh pr checkout` created in Module 3, so `gh` can delete it in your folder too. The flag `--delete-branch` removes the pull request branch after the merge. On the page, click **Delete branch** after the merge: the branch has done its job, and the merged commit stays on `main`. If you work alone with `--solo` and the merge box blocks you, use the administrator bypass offered there (the CLI flag `--admin` does the same).

Check that the issue closed. The docs say: "When you merge a linked pull request into the default branch of a repository, its linked issue is automatically closed." This works only when the pull request description has a closing keyword such as `Closes #<issue-number>` and the pull request targets the default branch.

```bash
gh issue view <issue-number> --json state --jq .state
```

You should see the pull request marked **Merged**, its branch deleted, and `CLOSED` as the state of the issue. If it says `OPEN`, the closing keyword was missing: close the issue by hand with `gh issue close <issue-number>`.

## Step 2: Watch the Deploy workflow

The merge is a push to `main`, and a push to `main` starts the `Deploy` workflow (and the `CI` workflow). Find the run and follow it:

```bash
gh run list --workflow Deploy --limit 3
gh run watch <run-id>
```

Replace `<run-id>` with the id in the first column of the newest run. You can also open the **Actions** tab. The workflow has three jobs:

| Job | What it does |
| --- | --- |
| `build` | Runs `npm test` again. Then `node scripts/workshop/stamp-version.mjs` writes the commit, the time and the run link into `site/version.json`, and the `site` folder is uploaded as the Pages artifact. A failing test stops everything here, so a broken `main` is never published. |
| `deploy` | Runs in the environment `github-pages` with `actions/deploy-pages`, and publishes the artifact. The job shows the address of the site. |
| `smoke test` | Reads the live site up to 12 times, 10 seconds apart, and fails unless it mentions Shipboard and `version.json` holds the commit that was deployed. |

The `smoke test` job is skipped for private repositories because some sites require sign-in. Only one deployment runs at a time (the concurrency group `pages`); a second deployment waits for the first.

You should see the jobs `build`, `deploy` and `smoke test` finish with green marks (the smoke test is shown as skipped for a private repository), and the run listed as completed with the conclusion `success`.

## Step 3: Verify the live site

Get the address of the site and open it:

```bash
gh api repos/{owner}/{repo}/pages --jq .html_url
```

You can also open the `deploy` job in the run: it links the site. A private repository can publish a public site. Check the site's visibility and sign in if access is restricted. If you get a 404 right after a deploy, wait a minute, and clear your browser cache.

Find the footer at the bottom of the page. It reads `v<sha7>` followed by `deployed <time> UTC`, where `<sha7>` is the first seven characters of the commit that was deployed. Now compare it with your repository:

```bash
git fetch origin
git switch --detach origin/main
git rev-parse --short=7 HEAD
```

The two seven-character ids must be the same, as long as nobody merged anything after yours. If your footer says `local build`, the page you opened was not built by the workflow: you are looking at a local copy, or `version.json` was not stamped. Also test the change itself: for the `blank-title` pull request, rename a card to blank text and check that the page refuses it and keeps the old title.

You should see the same seven characters after `v` in the footer and in the output of `git rev-parse --short=7 HEAD`, a deployed time of a few minutes ago, and your change working on the live page.

## Step 4: Add a required reviewer to the deployment (optional)

So far the merge was the only gate. Some teams add a second one in front of production: a required reviewer on the environment. Try it if your repository allows it.

> **Note**
> The docs say: "If you are on a GitHub Free, GitHub Pro, or GitHub Team plan, required reviewers are only available for public repositories." Users with a Free plan can configure environments only for public repositories. In a private repository you may not be able to do this step. Read it, skip the clicks and go to Step 5. Also, only the repository owner (personal account) or an admin (organization) can configure an environment.

1. Open **Settings** > **Environments** and select `github-pages`. If it is not listed, click **New environment** and name it `github-pages`.
2. Select **Required reviewers** and add yourself or your partner. You can add up to six people or teams, and only one of them needs to approve.
3. Leave **Prevent self-review** cleared if you work alone: it stops the person who started the deployment from approving it, and that person is you, since you merged. In a pair, you may select it and let your partner approve.
4. Click **Save protection rules**.

Start a deployment without a new commit and watch it wait:

```bash
gh workflow run Deploy
gh run list --workflow Deploy --limit 1
```

Open the run. The `build` job runs, and the `deploy` job waits for review. On the run page click **Review deployments**, select `github-pages`, and click **Approve and deploy**. Then the `deploy` job and the `smoke test` follow. **Reject** would fail the run, and nothing would be published.

When you are done, decide: keep the reviewer if a human should see every release, or remove it from the same page so the rest of the workshop is not slowed down.

You should see the `deploy` job stop at "waiting" until a reviewer approves, then continue and publish the same commit.

## Step 5: Roll back with a revert pull request

A bad deployment is fixed by a new pull request that undoes the old one, and not by a force push: the ruleset blocks force pushes on purpose, and the history stays honest. Use it when the smoke test fails or the page is wrong. A failed smoke test does not undo the deployment, because the site is already live. A test that fails in the `build` job publishes nothing.

You can rehearse the rollback now with the pull request you just merged. It is safe: a revert is a normal pull request, and you can revert it back.

First find the commit and how many parents it has:

```bash
git fetch origin
git switch --detach origin/main
git log --oneline -5
git show --no-patch --format=%P <sha>
```

Replace `<sha>` with the commit your pull request added to `main`. The last command prints the parents. The merge method decides which revert to use:

| You merged with | The commit has | Run |
| --- | --- | --- |
| **Squash and merge** or **Rebase and merge** | One parent | `git revert <sha>` |
| A merge commit | Two parents | `git revert -m 1 <sha>` |

For a merge commit, Git cannot know which side is the main line. The option `-m 1` says: take the first parent, which is the `main` side, so the revert removes what the branch added. Reverting a merge also tells Git that you do not want those changes, so merging the same branch again later brings only newer changes. To get the change back, revert the revert.

Now create the revert and send it through the same flow:

```bash
git switch -c revert-<pr-number>
git revert --no-edit <sha>
# for a merge commit use this instead: git revert --no-edit -m 1 <sha>
git push -u origin revert-<pr-number>
gh pr create --base main --title "Revert: <title of the pull request>" --body "Reverts #<pr-number>. The live page is wrong: <what you saw>."
```

If you prefer the page, open the merged pull request and click **Revert**. The docs say it creates a pull request that reverts the change, and you merge that pull request. They add: "You may need to revert individual commits if reverting the pull request causes merge conflicts or if the original pull request was not merged on GitHub."

The revert pull request is a normal pull request, so it needs the same things as every other: a green `test`, a Copilot review, a person who approves (or the administrator bypass if you work alone with `--solo`), and then the merge. Nobody is exempt, and in an incident that is exactly what you want. After the merge, `Deploy` runs again. Check the footer: it shows the new commit id (the revert commit), and the page behaves as before your change. If you want your change back, revert the revert the same way.

You should see a revert pull request that passes the same checks, a new `Deploy` run that succeeds, a footer with a different `v<sha7>` that matches `git rev-parse --short=7 HEAD` after `git fetch origin` and `git switch --detach origin/main`, and the page without your change.

## Step 6: Close the loop with the cycle time

The flow started with an issue and ends with a live deployment. Read the whole path for your issue:

```bash
npm run track -- --issue <issue-number>
```

The tracker only reads. It prints nine stages with a mark for each, and the time between one stage and the next. At the end it prints `Issue to deployment:` with the total. You can see the same in the Flow tracker of the Agentic SDLC canvas.

The times come from these places, so you can check them by hand:

| Stage | Timestamp |
| --- | --- |
| Issue written | The creation time of the issue |
| Analyzed | The analyst comment: the one with the gh-aw `issue-analyst` footer |
| Marked ready | The time the label `agent:ready` was added |
| Assigned to Copilot | The assignment event in the issue timeline |
| Draft pull request | The creation time of the pull request |
| Copilot code review | The first review submitted by Copilot |
| Human approval | The last approval by a person. If you merged alone with the `--solo` bypass, there is no approval: the tracker marks the stage `[-]` and names the bypass |
| Merged | The time the pull request was merged |
| Deployed | The end of the `Deploy` run for the merge commit |

The cycle time is the end of the `Deploy` run minus the creation time of the issue. Work it out by hand once: subtract the two times, and compare your result with the line `Issue to deployment:`. Then find the stage where most of the time went. It is often a stage where a person had to act: the approval, or the **Approve and run workflows** click, rather than the agent.

You should see all nine stages marked done (`[x]`), a line `Issue to deployment:` with a duration, and the same duration when you subtract the issue time from the deployed time by hand. If you work alone, *Human approval* shows `[-]` with `No approval: <you> merged with the ruleset bypass`. That is the solo shortcut, not an error: a team needs a second person here.

## Check yourself

- Why does the footer show the commit, and why is that a better proof than "the workflow was green"?
- Which merge method did you use, and which `git revert` command does it need?
- The smoke test failed after the deployment. Is the old version back on the site? What do you do?
- What does a required reviewer on `github-pages` protect that the pull request approval does not?
- Which stage took the most time in your flow, and who or what was waiting?
- Why is a revert a pull request and not a force push?

## Troubleshooting

**The deployment fails in the Pages steps and mentions a missing or disabled Pages site.**
Pages is not set up for the repository. Run `npm run setup -- --apply --only pages`, or open **Settings** > **Pages** > **Build and deployment** and set **Source** to **GitHub Actions**. You need admin or maintainer permissions. Run the `Deploy` workflow again with `gh workflow run Deploy`.

**The site shows a 404 on the first deployment.**
The docs say that when the publishing source is a GitHub Actions workflow, the artifact you deploy must include the entry file at the top level of the artifact. Here that is `site/index.html`, so keep it in the `site` folder and not in a subfolder. If the page is for a private repository, clear your browser cache and check that you are signed in. Wait a minute, and check GitHub's status page.

**The `deploy` job fails with a permission error.**
The workflow needs `pages: write` and `id-token: write`, and they are set in `deploy.yml`. If a permission error appears, check that nobody changed the `permissions` block of the workflow, and that Pages deploys from GitHub Actions (above).

**The `deploy` job waits and never starts.**
The environment `github-pages` has a required reviewer, a wait timer or a branch rule. Open the run: if it says it is waiting for review, a reviewer clicks **Review deployments**. If you are the only reviewer and **Prevent self-review** is selected, you cannot approve your own run: clear that box or ask a second person. If the branch rule does not allow `main`, change the **Deployment branches** setting of the environment.

**The smoke test fails.**
Open the log of the job. If it says the version does not match, an older deployment is still being served: wait for the site and run the job again. If it says the page does not mention Shipboard, the site is wrong: revert as in Step 5.

**The `build` job fails.**
The tests fail on `main`, so nothing is published. Open the failing step. Revert the pull request that broke it, as in Step 5, or fix forward with a new pull request.

**The merge button is blocked.**
Read the merge box. It names what is missing: an approval, a green `test`, a conversation to resolve, or a second approver. See the troubleshooting list in [Module 3, review](../module-3-review/review.md).

**The issue did not close after the merge.**
The pull request description did not contain `Closes #<issue-number>`, or the pull request did not target the default branch. Close the issue by hand and note it for the template.

## Going further

- [Managing environments for deployment](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments): required reviewers, wait timer, branch rules.
- [Reviewing deployments](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/review-deployments): approve or reject a waiting deployment.
- [Configuring a publishing source for your GitHub Pages site](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site): the setting **GitHub Actions**.
- [Troubleshooting 404 errors for GitHub Pages sites](https://docs.github.com/en/pages/getting-started-with-github-pages/troubleshooting-404-errors-for-github-pages-sites).
- [Reverting a pull request](https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/reverting-a-pull-request).
- [About pull request merges](https://docs.github.com/en/pull-requests/reference/pull-request-merges): merge commit, squash and rebase.
