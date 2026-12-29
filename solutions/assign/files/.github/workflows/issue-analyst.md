---
name: Issue analyst
description: Analyze a new Shipboard issue, label it and post a short analysis. A person decides who builds it.
on:
  issues:
    types: [opened, reopened]
  workflow_dispatch:
    inputs:
      issue_number:
        description: "Issue number to analyze"
        required: true
        type: string
permissions:
  contents: read
  issues: read
  copilot-requests: write
engine:
  id: copilot
  agent: issue-analyst
model: router
concurrency:
  group: issue-analyst-${{ github.event.issue.number || inputs.issue_number }}
  cancel-in-progress: false
  job-discriminator: ${{ github.event.issue.number || inputs.issue_number }}
timeout-minutes: 10
max-ai-credits: 200
max-daily-ai-credits: 1000
tools:
  edit: false
  github:
    toolsets: [issues, repos]
safe-outputs:
  add-labels:
    target: "*"
    allowed: [agent:ready, agent:needs-info, agent:blocked, type:bug, type:feature, type:docs, type:question]
    max: 1
    max-labels: 2
  add-comment:
    target: "*"
    max: 1
---

# Issue analyst

Analyze issue #${{ github.event.issue.number }}${{ github.event.inputs.issue_number }} in `${{ github.repository }}` and tell people whether a coding agent can build it. Follow your custom agent instructions for the rules and the format.

## Mode: gated

You decide, and a person hands over. Never assign anyone.

- Ready: add `agent:ready` and the type label, post the comment, and end it with "A person can now assign Copilot to this issue."
- Not ready: add `agent:needs-info` when the issue is unclear or incomplete, or `agent:blocked` when it asks for something out of scope (changes to `.github/`, secrets, deployment or dependencies), plus the type label. Post the comment with the specific questions or the reason.

## Steps

1. Read the issue. Read `README.md`, `.github/copilot-instructions.md` and the files under `site/` that the change would touch.
2. If the issue already has `agent:ready`, `agent:needs-info` or `agent:blocked`, a person has decided: call `noop` with the reason and stop.
   If the title starts with `[factory report]`, it is the weekly report from the Copilot automation, not a request: call `noop` and stop.
3. Decide with the ready rules from your instructions. Choose exactly one type: `type:bug`, `type:feature`, `type:docs` or `type:question`.
4. Make one `add_labels` call with the verdict label and the type label. Use only the labels the safe output allows.
5. Make one `add_comment` call on the issue. Follow the analysis format from your instructions, in at most 12 lines. Add no marker line and no HTML comment: gh-aw removes them and marks the comment with its own footer.
6. Do not assign anyone. A person decides who starts the work.
