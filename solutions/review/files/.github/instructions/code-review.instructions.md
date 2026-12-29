---
applyTo: "**"
excludeAgent: "cloud-agent"
---

# Review rules for Shipboard

These rules are for Copilot code review only. Name the rule in each comment.

## Behavior

- Check the change against the acceptance criteria of the linked issue. Say which criterion is not met.
- The pull request description contains `Closes #<issue number>`.

## Tests

- A test in `tests/` covers the change.
- A bug fix has a test that would fail without the fix.

## Scope

- Flag any change under `.github/`, to deployment settings, to `site/version.json`, to `package.json` or to dependencies.
- Flag any change outside `site/`, `tests/` and `docs/`.

## Accessibility in `site/`

- Use real `button` and `input` elements, and give every input a label.
- Keep the focus outline visible.
- Do not use color as the only signal. Keep text contrast readable.

## Safety and wording

- Flag secrets, tokens and personal data in code, tests and docs.
- Keep wording plain and short. No jargon in user-facing text.
