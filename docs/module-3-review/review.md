# Module 3: Review with a ruleset and a human

Copilot cloud agent opened a draft pull request. Nothing so far stops that change from going anywhere. In this lesson you add the guard rails: a branch ruleset on `main`, review rules for Copilot code review, a pull request template and a code owners file. Then you use them on a real Copilot pull request: read its checks, weigh the Copilot review, ask Copilot for one fix, and approve it as a person.

The point is the split of work. Copilot reviews fast and finds many small things. A person decides whether the change does what the issue asked. Copilot's review never replaces that approval.

You need: the repository from the earlier modules with its `test` check working, admin rights on the repository (the ruleset is an admin setting), `gh` signed in, and at least one open draft pull request made by Copilot (from Module 2). About 30 minutes.

> **Note**
> If you work alone, use `--solo` in Step 1. It lets an administrator merge a pull request without a second person. It is a workshop shortcut, not a team setting. If your repository is private, your plan may limit rulesets; the script tells you when it does. The instructions you meet here build on [Module 0, context for agents](../module-0-foundation/03-context.md).

## Step 1: Create the branch ruleset

Read what the script will send. A dry run changes nothing.

```bash
npm run setup -- --only ruleset
```

You should see `Dry run for the current repository. Nothing is sent to GitHub.` and then a JSON document named `Shipboard main branch` with `enforcement` set to `active`. Read its `rules`:

| Rule in the JSON | What it does on `main` |
| --- | --- |
| `deletion` | `main` cannot be deleted. |
| `non_fast_forward` | Force pushes are blocked, so nobody rewrites history. |
| `pull_request` | Changes arrive only through a pull request. It needs 1 approving review, an earlier approval is dismissed when new commits change the diff, and every review conversation must be resolved before merge. Code-owner review and approval of the last push are off. |
| `required_status_checks` | The check named `test` (from `ci.yml`) must pass. The branch does not have to be up to date first. |
| `copilot_code_review` | Copilot is asked to review every pull request, again on every push, and also on drafts. |

Two details matter later. The pull request rule requires 1 approving review, and the Copilot rule only requests a review: Copilot's review does not count as that approval (see Step 3). Details of every rule are in [Available rules for rulesets](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets).

Now create it. In a pair or a team, run the first command. Alone, run the second one, with `--solo`:

```bash
npm run setup -- --apply --only ruleset
npm run setup -- --apply --only ruleset --solo
```

`--solo` adds one bypass entry for the repository Admin role, with the mode `pull_request`. The GitHub docs describe that mode like this: "The selected actor is now required to open a pull request ... The actor can then choose to bypass any branch protections and merge that pull request." So you still open a pull request and still see the checks, but an administrator can merge it without a second approver. See [Creating rulesets for a repository](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/creating-rulesets-for-a-repository).

Run it again whenever you like: the script finds the ruleset by name and updates it. Then check it:

```bash
npm run doctor
```

You should see a line `done` with `Ruleset "Shipboard main branch": created ruleset` and an id after the apply (`updated ruleset` on a repeat), then `Done. Check it with: npm run doctor`. The doctor passes the checks `ruleset` and `copilot-review`, and **Settings** > **Rulesets** > **Rulesets** lists `Shipboard main branch` as active.

## Step 2: Add the review files through a pull request

Copy the lab files. The dry run lists them first.

```bash
npm run solution -- review
npm run solution -- review --apply
```

You should see three files added: `.github/CODEOWNERS`, `.github/instructions/code-review.instructions.md` and `.github/pull_request_template.md`.

Read them before you push them:

- `code-review.instructions.md` starts with `applyTo: "**"` and `excludeAgent: "cloud-agent"`. The docs describe `excludeAgent` as an optional keyword that takes `"code-review"` or `"cloud-agent"`. Excluding the cloud agent means only Copilot code review reads this file, so the rules for the reviewer do not change what the agent writes. The rules are short and checkable: the change meets the acceptance criteria, a test covers it, nothing changes under `.github/` or in dependencies, accessibility basics hold in `site/`, no secrets, plain wording. See [Adding repository custom instructions](https://docs.github.com/en/copilot/how-tos/copilot-on-github/customize-copilot/add-custom-instructions/add-repository-instructions).
- `pull_request_template.md` gives every pull request the same four headings: Issue (`Closes #`), What changed, How I tested it and a checklist of four items. GitHub reads the file `.github/pull_request_template.md` for new pull requests. See [Creating a pull request template for your repository](https://docs.github.com/en/communities/using-templates-to-encourage-useful-issues-and-pull-requests/creating-a-pull-request-template-for-your-repository).
- `CODEOWNERS` contains comments only. Code owners are requested for review when a pull request changes code they own, and they are not requested on drafts until the draft is marked ready. Owners need write access. See [About code owners](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-code-owners).

Open `.github/CODEOWNERS`, remove the `#` and the space at the start of the last line, and put your own account in:

```text
* @<your-account>
```

Replace `<your-account>` with your GitHub handle, for example `* @mona`. This workshop does not make code-owner approval required, so the file only requests you as a reviewer.

Now push the files. Pushing to `main` no longer works because the new rule requires a pull request, so this is the first real use of the flow:

```bash
git switch -c add-review-files
git add .github
git commit -m "Add review rules, pull request template and code owners"
git push -u origin add-review-files
gh pr create --base main --title "Add review rules, pull request template and code owners" --body "Adds the review rules, the pull request template and the code owners file. There is no issue for this change."
```

There is no issue for this change, so the description has no `Closes` line. The template does not apply yet, because GitHub reads it from `main`. Copilot code review reads custom instructions from the head branch, so this pull request can already be reviewed with the rules you added.

Wait for the `test` check. If you used `--solo`, merge the pull request with the administrator bypass offered in the merge box once the check is green. If you work in a pair, ask your partner to approve it, then merge it. Then update your folder:

```bash
git fetch origin
git switch --detach origin/main
```

You should see the pull request with a running or green `test` check, a Copilot review on it (a review usually takes less than 30 seconds), a merge box that asks for approval (or offers the bypass if you used `--solo`), and after the merge the three files in your folder.

## Step 3: Set the effort of Copilot code review

Open **Settings** > **Copilot** > **Code review** of your repository.

The effort levels are Lite, Balanced and Max, and there is also Adaptive. The docs say Adaptive lets Copilot choose the effort by the complexity and risk of the change, and never above the maximum you set. The default is Balanced unless you set another level. The workshop recommends **Adaptive**, with the maximum left at its default. The docs warn: "Balanced and Max reviews use more AI credits, and may consume marginally more GitHub Actions minutes." So a higher level is a cost decision, not a free upgrade.

On the same page, look for the two approval options named **Allow Copilot to approve pull requests** and **Allow Copilot approvals to count toward merge requirements**, with an optional list of file paths. Leave both **off**. The docs state: "By default, Copilot's reviews do not count toward required approvals." You keep that default for three reasons:

- The workshop teaches the human approval as its own step. A review that counts as an approval would remove it.
- Copilot can be wrong. The docs say to validate its feedback carefully and to add a human review to it.
- The docs say that a Copilot approval is dismissed when new commits follow it. You would need a person after the last push anyway.

If you cannot open the setting, continue. The default level is Balanced, and the rest of this lesson works with it. The full list of settings is in [Configuring Copilot code review](https://docs.github.com/en/copilot/how-tos/copilot-on-github/set-up-copilot/configure-code-review).

You should see the code review page with an effort level set (Adaptive, or Balanced if you could not change it) and the approval options off.

## Step 4: Review the Copilot pull request

In the Copilot app, open **Flow tracker** for your pinned issue and open its linked pull request. **PR checks** takes you to the check results on GitHub. Back in this Guide step, **Compare the PR with the issue criteria** asks Copilot for a read-only comparison. Verify its evidence yourself; asking this doesn't start a review, approve, or merge the PR.

Without the canvas, find the pull request that Copilot opened for your issue:

```bash
gh pr list --state open
```

It is a draft. Copilot cloud agent cannot mark its pull request as ready for review, so a person does it. Open the pull request, scroll to the merge box and click **Ready for review**, or run:

```bash
gh pr ready <pr-number>
```

Replace `<pr-number>` with the number from the list. Then read the pull request in this order:

1. **Checks.** Run `gh pr checks <pr-number>`. You want a green `test`. By default, workflows are not triggered on a Copilot pull request until a person with write access reviews the code and clicks **Approve and run workflows** in the merge box. Click it if you see it, after a quick look at the diff. Be careful when the changes include `.github/workflows/`: this lab expects no such change.
2. **Description.** The pull request description should name the issue with `Closes #<issue-number>`. When the issue number is missing, the issue will not close at merge.
3. **Files changed.** Run `gh pr diff <pr-number> --name-only`. Every path should start with `site/`, `tests/` or `docs/`.
4. **Copilot review comments.** Open the **Conversation** and **Files changed** tabs. Read each comment. A comment may carry a suggested change you can commit.

For each Copilot comment decide: valid, partly valid or not valid. Ask yourself:

- Does it point at a real problem in this diff, or at code the change did not touch?
- Does it break an acceptance criterion of the issue, or only prefer another style?
- Is it already covered by a test or by a rule in `copilot-instructions.md`?
- Would acting on it move the change outside `site/`, `tests/` and `docs/`?

A comment that is not valid needs no code. Reply with your reason and resolve the conversation: the ruleset requires that every conversation is resolved before the merge. A reply is for people. The docs say Copilot cannot see replies to its comments. When you re-run a review, Copilot may repeat earlier comments, even if you resolved or downvoted them.

You should see a green `test` check, a list of paths inside `site/`, `tests/` and `docs/`, and each Copilot comment either marked as acted on or resolved with a reason.

## Step 5: Ask Copilot for one fix

Choose something specific. A vague request such as "improve this" gives you a vague change. A good request names the file, the case and the result.

For the `blank-title` pull request, write a comment on the pull request:

```text
@copilot Add a test in tests/board.test.mjs for renaming a card to a title that has only spaces. The test must show that the old title is kept.
```

For another pull request, ask for one small thing in the same style, such as a missing test, a missing criterion of the issue, or a clearer message. Do not ask for a new feature.

The docs say a mention of `@copilot` in a comment asks Copilot to make changes, and that you can also push commits to the branch yourself. Watch what happens:

```bash
gh pr view <pr-number> --json commits --jq ".commits[].messageHeadline"
```

Run it again after a minute or two. Because the ruleset reviews new pushes, Copilot reviews the new commit as well. If workflows need approval, inspect the new diff and select **Approve and run workflows** again to get a fresh `test` result. The new push also dismisses an earlier review approval, so approve only after the last push.

You should see a new commit from Copilot on the pull request branch, a new Copilot review for it, and a green `test` check for the commit that has the new test.

## Step 6: Approve as a person

The person who asked Copilot cloud agent to create a pull request cannot approve it. The docs describe this as keeping "the expected controls in the 'Required approvals' rule and branch protection". It means one thing for you today:

- **In a pair or team:** the person who started the Copilot session does not approve. Their partner does. Swap: you approve your partner's pull request, and they approve yours. If an automation assigned Copilot, count the person who opened the issue as the one who started it. That is a workshop rule, so that there is always a second person.
- **Alone, with `--solo`:** you cannot approve your own Copilot pull request. Do the review below anyway, write the result as a comment with `gh pr comment <pr-number> --body "Reviewed: criteria met, tests fail without the fix."`, and use the administrator bypass in the merge box. This is a workshop shortcut. A team needs a second person. The flow tracker in Module 4 shows this stage as `[-] Human approval: No approval: <you> merged with the ruleset bypass`.

Before you approve, check these four things:

1. **Acceptance criteria.** Open the issue. Go through each criterion in the issue and find the line of the diff or the test that meets it. For `blank-title` there are four criteria, among them that a blank rename is refused and that surrounding spaces are trimmed.
2. **Scope.** The diff stays in `site/`, `tests/` and `docs/`. Nothing under `.github/`, nothing in `package.json`, nothing in `site/version.json`.
3. **The tests fail without the fix.** Try it on your machine. Replace the changed source file by the one from `main` and run the tests:

   ```bash
   gh pr checkout <pr-number>
   git fetch origin
   git checkout origin/main -- site/board.js
   npm test
   git checkout HEAD -- site/board.js
   ```

   The new test must fail while the old source file is in place. The last line puts the fix back. Use the file that the pull request changed, which `gh pr diff <pr-number> --name-only` lists.
4. **Review conversations.** Every Copilot comment is acted on or resolved, and the last Copilot review is for the latest commit.

When all four hold, approve:

```bash
gh pr review <pr-number> --approve --body "Criteria met. Tests fail without the fix. Scope is site, tests and docs."
```

The docs say the same from the other side: if your repository requires pull request approvals, your approval of a Copilot pull request you started won't count toward the required number, and another reviewer must approve it before it can be merged. See [Reviewing Copilot's output](https://docs.github.com/en/copilot/how-tos/copilot-on-github/use-copilot-agents/review-copilot-output). Do not merge yet: [Module 4, merge and deploy](../module-4-merge-deploy/merge-and-deploy.md) does that.

You should see the approval of your partner on the pull request (or your own review comment if you work alone), the `test` check green for the latest commit, no unresolved conversation, and a merge button that is no longer blocked.

## Check yourself

- Why does Copilot's review not count as the approval, and which setting would change that?
- Which person cannot approve a Copilot pull request, and who can?
- Why is `excludeAgent: "cloud-agent"` set in `code-review.instructions.md`?
- What happens to an approval when Copilot pushes a new commit, and what do you do about it?
- Which of the Copilot comments on your pull request did you reject, and what was your reason?
- What does `--solo` change in the ruleset, and why is it not a good team setting?
- How do you prove that a test really tests the fix?

## Troubleshooting

**No Copilot review appeared.**
A review usually takes less than 30 seconds, so wait a minute and reload. Then run `npm run doctor` and look at the check `copilot-review`: it fails when the ruleset has no Copilot code review rule. Run `npm run setup -- --apply --only ruleset` again. A pull request that was opened before the rule may need a manual request: open **Reviewers** on the pull request and request Copilot.

**The `test` check never ran.**
Check **Copilot workflow approval** in `npm run doctor`. If the merge box asks for approval, review the diff and select **Approve and run workflows**. Otherwise, open the **Actions** tab and check that the `CI` workflow exists in `.github/workflows/ci.yml` and ran for the branch.

**I cannot approve the pull request, or the merge box still asks for a review after I approved.**
If you started the Copilot session, you cannot approve this pull request: the docs say Copilot cloud agent prevents the user who asked for it from approving. Ask your partner to approve. If you work alone and created the ruleset with `--solo`, use the administrator bypass in the merge box.

**The merge box asks for two approvals.**
The docs describe the option "Require an additional approval for unattributed Copilot pull requests", which is on by default in rulesets: when Copilot opens a pull request that is not attributed to a person, the ruleset requires one more approval than you configured. Get a second approver, or ask an administrator to clear that option in the ruleset. In a pair, both partners can approve.

**My approval disappeared.**
The ruleset dismisses an approval when new commits are pushed that change the diff. Approve again after the last push.

**The merge is blocked by unresolved conversations.**
The ruleset requires every review conversation to be resolved. Open each thread, reply if useful and click **Resolve conversation**.

**`npm run setup -- --apply --only ruleset` failed.**
The script reports a plan limit or missing admin rights. Create the same ruleset by hand in **Settings** > **Rulesets** > **Rulesets** > **New ruleset** > **New branch ruleset** with the rules from Step 1, then run `npm run doctor`.

**`git push origin HEAD:main` is rejected.**
That is the ruleset working. Create a branch, push it and open a pull request, as in Step 2.
