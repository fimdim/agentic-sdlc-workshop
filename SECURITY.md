# Security policy

## Reporting a vulnerability

Please do not report security vulnerabilities through public GitHub issues, discussions or pull requests.

Use [GitHub private vulnerability reporting](https://docs.github.com/en/code-security/security-advisories/guidance-on-reporting-and-writing-information-about-vulnerabilities/privately-reporting-a-security-vulnerability) instead: on this repository, open the **Security** tab and select **Report a vulnerability**. Include:

- what is affected (file, script, workflow or lesson step)
- steps to reproduce, or a proof of concept
- the impact you expect

You will get an acknowledgement as soon as possible. Fixes are released on `main`; there are no maintained older versions.

## Scope

This repository is a training workshop. It deliberately contains:

- **A fake secret** (`token=WORKSHOPDEMO0000000000000000`) used in [Module 6](docs/module-6-security-quality/security-and-quality.md) to demonstrate push protection. It is not a real credential.
- **A prompt-injection seed issue** in [`workshop/seed-issues.json`](workshop/seed-issues.json) that tests whether the issue analyst ignores instructions in issue text.

Reports about these intentional examples are out of scope. Reports about the workshop scripts, workflows, canvas extension or lab solutions behaving unsafely in a participant's own copy are in scope.

## Running the workshop safely

- Use a dedicated practice repository with sample data, never production code or issues.
- Check who can see your GitHub Pages site before publishing.
- Set an AI credit budget before running Copilot cloud agent, agentic workflows or Copilot Automations.
- Preview scripts such as `npm run reset` without `--apply` before applying them.
