# Module 0.2: Ship by hand

In this lesson you ship one small change yourself, before any agent does. You run the app, change it on a branch, open a pull request, watch the checks, merge, and watch the site deploy. Later, agents use the same pipeline, so you should know it by heart. It takes about 15 minutes.

You need your repository from [Module 0.1](01-setup.md), cloned on your computer, with Pages set to **GitHub Actions** and `npm test` passing.

## Step 1: Run the app

Start the local server from the root of your repository:

```bash
npm start
```

The terminal prints a line like `Shipboard on http://localhost:<port>`. Open that address in your browser. Add an idea with a title, then move it from **Idea** to **Doing** and **Shipped**. Stop the server with `Ctrl+C` when you are done.

You should see the Shipboard board with the columns Idea, Doing and Shipped, and the footer text `local build`.

## Step 2: Make a tiny change on a branch

Create a branch and change the tagline. Do not work on `main`.

```bash
git switch -c change/tagline
```

Open `site/index.html` and find the tagline in the header:

```text
<p class="tagline">Move ideas from <strong>Idea</strong> to <strong>Shipped</strong>.</p>
```

Change it to something visible, for example:

```text
<p class="tagline">Move ideas from <strong>Idea</strong> to <strong>Shipped</strong>, one small step at a time.</p>
```

Run the tests again, then run the app and look at the page:

```bash
npm test
npm start
```

You should see your new tagline under the title, and all tests still pass.

## Step 3: Open a pull request

Commit the change, push the branch and open a pull request with the GitHub CLI:

```bash
git add site/index.html
git commit -m "Change the tagline"
git push -u origin change/tagline
gh pr create --fill
```

`--fill` takes the title and body from your commit. The command prints the URL of the pull request.

You should see a pull request URL, and your commit on the **Files changed** tab of the pull request.

## Step 4: Watch the test check

The pull request starts the `CI` workflow (`.github/workflows/ci.yml`). It has one job, named `test`. The job checks the syntax of `site/board.js` and `site/app.js` and runs `npm test`. Watch it from the terminal:

```bash
gh pr checks --watch
```

You can also open the **Checks** tab of the pull request.

You should see the check `test` finish with a pass.

## Step 5: Merge the pull request

Merge the pull request and delete its branch. Then bring your folder up to date with `main` on GitHub:

```bash
git switch --detach
gh pr merge change/tagline --squash --delete-branch
git fetch origin
git switch --detach origin/main
```

The first command leaves the branch but keeps your files as they are, so `gh` can delete the branch both on GitHub and in your folder. The last two commands download the merged `main` and put your folder on it. Git may warn that you are leaving 1 commit behind: that is your branch commit, and the squash merge already put its change on `main`.

> **Note**
> Why not `git switch main` and `git pull`? If you work in a GitHub Copilot app session, your folder is a git *worktree*: a second folder that shares one repository with another folder. `main` is usually checked out in that other folder, and git refuses to check out the same branch twice. It fails with `fatal: 'main' is already used by worktree at '<path>'`. The commands above work in a worktree and in a normal clone. Git prints `HEAD is now at <sha>`: your folder is on a commit, not on a branch. That is expected, and every lesson starts a change with `git switch -c <branch>`.

> **Note**
> Nothing requires an approval yet, so you can merge your own pull request. In Module 3 you add a ruleset that requires a pull request, the `test` check and one approval.

You should see the pull request marked as merged, `HEAD is now at` followed by the merged commit, and your new tagline in `site/index.html`.

## Step 6: Watch the deploy

The merge is a push to `main`, and that starts the `Deploy` workflow (`.github/workflows/deploy.yml`). Find the run and watch it:

```bash
gh run list --workflow deploy.yml --limit 1
gh run watch <run-id>
```

The workflow has three jobs:

1. `build` runs the tests, stamps the version into `site/version.json` and packages `site/`.
2. `deploy` publishes the package to GitHub Pages. It uses the `github-pages` environment, which GitHub creates on the first deploy if it does not exist yet.
3. `smoke test` opens the live site and checks that it shows the commit you just deployed. It retries for about two minutes.

> **Note**
> This workshop skips the `smoke test` job for private repositories because the site may require sign-in. Repository visibility alone does not tell you who can see the site. Check the live version by hand in the next step.

You should see `build` and `deploy` pass. In a public repository you should also see `smoke test` pass. In a private repository you should see it skipped.

## Step 7: Find your deployment on the live site

Get the address of your site and open it:

```bash
gh api repos/<your-account>/<your-repo>/pages --jq .html_url
```

The address usually looks like `https://<your-account>.github.io/<your-repo>/`. The `Deploy` run also shows it on the `deploy` job. Compare the footer with your latest commit:

```bash
git rev-parse --short=7 HEAD
```

You should see your new tagline and a footer in the form `v<sha7> · deployed <time>`. The seven characters match the output of the command above. The footer no longer says `local build`.

## Check yourself

- Which workflow ran on the pull request, and which job named `test` did it contain?
- Which event started `Deploy`?
- Where does the footer text come from?
- Why is the `smoke test` job skipped in a private repository?

## Troubleshooting

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| `fatal: 'main' is already used by worktree at '<path>'` | You ran `git switch main` in a worktree, for example a GitHub Copilot app session. | Run `git fetch origin` and `git switch --detach origin/main` instead. Step 5 explains why. |
| `gh pr merge` skipped deleting the local branch and suggests `git worktree remove` | You merged while your worktree was still on the pull request's branch. | Do not remove the worktree: it is your session's folder. The branch on GitHub is deleted. Run `git fetch origin`, `git switch --detach origin/main` and `git branch -D change/tagline`. |
| The `test` check never starts | Actions is disabled, or the workflow is waiting. | Enable Actions in **Settings > Actions > General**. Open the **Actions** tab and check for a waiting run. |
| `build` fails at `Test before deploying` | A test fails on `main`. | Run `npm test` locally, fix the test, and push through a pull request. |
| `deploy` fails or never finds Pages | Pages is not set to **GitHub Actions**. | Run `npm run setup -- --apply --only pages`, then re-run the failed workflow with `gh run rerun <run-id>`. |
| `deploy` waits for approval | The `github-pages` environment requires a reviewer. | Approve the deployment in the run, or remove the required reviewer in **Settings > Environments**. |
| `smoke test` fails in a public repository | The live site is still showing the old version. | Wait a minute and re-run the job. If it keeps failing, open the site and read the footer. |
| The footer still says `local build` | You opened `localhost`, or the browser cached the page. | Open the Pages address and reload the page without the cache. |
| The Pages address shows 404 | Pages is not deployed yet, or the site is published privately (GitHub Enterprise Cloud only) and you are not signed in with access. | Check that `deploy` passed and **Settings > Pages** shows the address. For a private site, sign in to GitHub in the browser, then reload. |

## Going further

- Add a required reviewer to the `github-pages` environment and run `gh workflow run deploy.yml` to see a deployment wait for approval. Remove it afterwards.
