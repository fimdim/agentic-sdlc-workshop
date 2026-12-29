# Solutions

The repository root is the starter. Each folder here holds the finished files of one lab, in the same paths they have in the repository. Use them to compare your work, or to catch up when a lab is blocked and you want to continue with the next one. You never need them to finish a lab.

## The labs

The list comes from `manifest.json`. A lab that requires another lab copies it first.

| Lab | Folder | What it adds | Requires |
| --- | --- | --- | --- |
| Module 0 | `module-0` | Repository instructions, two path-specific instruction files, the `issue-analyst` agent and `copilot-setup-steps.yml` | none |
| Module 1 | `analyse` | The issue analyst as an agentic workflow: `issue-analyst.md`, its lock file and `.github/aw/actions-lock.json`. It labels and comments, a person assigns Copilot. | `module-0` |
| Module 2 | `assign` | The Module 1 issue analyst with a daily AI credit cap (`max-daily-ai-credits: 1000`). It still never assigns anyone: a person assigns Copilot. | `module-0` |
| Module 3 | `review` | A pull request template, `CODEOWNERS` and review instructions for Copilot code review | none |
| Module 5 | `operate` | `aw-lint.yml`, which checks that the lock files match the Markdown, and a snapshot of the weekly factory report automation in `automations/` | none |
| Module 6 (optional) | `security` | A Dependabot configuration and a dependency review workflow | none |

The lessons that use them: [Module 0.3](../docs/module-0-foundation/03-context.md), [Module 1](../docs/module-1-analyse/analyse.md), [Module 2](../docs/module-2-assign/assign.md), [Module 3](../docs/module-3-review/review.md), [Module 5](../docs/module-5-operate/operate.md) and [Module 6](../docs/module-6-security-quality/security-and-quality.md).
## How to catch up

Run these commands from the repository root. Nothing changes until you add `--apply`.

```bash
npm run solution
npm run solution -- analyse
npm run solution -- analyse --apply
```

- `npm run solution` lists the labs.
- `npm run solution -- <lab>` is a dry run. It lists each file as `new`, `changed` or `same` and changes nothing.
- `npm run solution -- <lab> --apply` copies the files and overwrites files that differ, so commit or stash your own work first.
- `--no-deps` skips the labs that the lab requires.

Review the result with `git status` and `git diff`, then commit and push it to `main` like any other change. Labs that add files under `.github/workflows/` only take effect on the default branch.

## The issue-analyst workflow (Modules 1 and 2)

The solutions use `GITHUB_TOKEN` for Copilot requests by default. Keep it if analysis works. If it cannot make Copilot requests and your policy permits a PAT, follow [Module 1 Step 2](../docs/module-1-analyse/analyse.md): set `COPILOT_GITHUB_TOKEN` once, then remove `copilot-requests: write` from the copied workflow's Markdown **after every copy and before compiling**. Otherwise gh-aw ignores the PAT.

The workflow assigns no one, so no token for assignment is needed. In [Module 2](../docs/module-2-assign/assign.md) a person assigns Copilot.

The `analyse` and `assign` labs copy the Markdown workflow and a reference lock file. The workshop pins no gh-aw version: the lock files in the `solutions/analyse` and `solutions/assign` folders were compiled with the stable release that was current when they were last updated, and each one records it as `compiler_version` in its first line. Some details depend on your repository, and your gh-aw may be newer, so recompile after you copy:

```bash
gh aw compile --strict
git add .github
git commit -m "Compile the agentic workflows"
```
Commit the `.md` file and its `.lock.yml` file together. The Module 5 check, `aw-lint.yml`, reads the gh-aw version from your lock files, installs it with the [setup-cli action](https://github.com/github/gh-aw/tree/main/actions/setup-cli), runs `gh aw compile --strict` and fails when the lock files in the repository do not match the Markdown. It shows a notice when a newer stable gh-aw exists. Install the extension with `gh extension install github/gh-aw` and upgrade it with `gh extension upgrade gh-aw`. The solutions also copy `.github/aw/actions-lock.json`, which pins the actions that the compiled workflows use by commit SHA.

Maintainers: `npm run solutions:compile -- --check` recompiles with each lab's committed action pins, like a participant checkout. To refresh pins and reference lock files, run `npm run solutions:compile` with GitHub connectivity and the latest stable gh-aw, then check them again.

Copying a workflow does not copy secrets. After pushing, run `npm run doctor` to check the compiled workflow and required secret names on the default branch.

## The weekly report automation (Module 5)

Besides `aw-lint.yml`, the `operate` lab holds a snapshot in `automations/`: a `manifest.json`, one `.json` file with the settings (name, type, model, tools, schedule and write scope) and one `.prompt.md` file with the prompt. `npm run solution -- operate --apply` does not create the automation. Preview and apply the snapshot with the import command:

```bash
npm run automations:import -- --dir solutions/operate/automations
npm run automations:import -- --dir solutions/operate/automations --apply
```
The first command shows what would be created or changed in your repository. The second creates or updates the shared automation; it never deletes one. You can also create it from the definitions with `npm run automations -- --apply`, as the lesson does. This needs a paid Copilot plan that includes Copilot Automations. Public repositories work too; see [Plans and availability](../README.md#plans-and-availability).

The snapshots are generated files. A maintainer rebuilds them from `scripts/automations/definitions.mjs` and the prompts in `scripts/automations/prompts/` with:

```bash
node scripts/automations/write-snapshots.mjs
```

Do not edit the snapshots by hand. To save your own automations as files, use `npm run automations:export`.
