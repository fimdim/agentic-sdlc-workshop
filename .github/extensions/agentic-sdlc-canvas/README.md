# Agentic SDLC canvas

A Copilot extension that turns the Agentic SDLC Workshop into a guided panel next to your chat. It is optional: every lesson also works from `docs/` and the terminal.

## Open it

Open your own local workshop checkout as a project in the GitHub Copilot app, then ask: "open the Agentic SDLC canvas". The bundled extension starts on first open; there is no separate installation.

You can use Guide and Simulate before signing in to `gh`. For Doctor and Flow tracker, put `node` (the version in `.nvmrc`) and `gh` on your PATH and sign in with `gh auth login`. The canvas uses your login and the GitHub repository resolved from your checkout.

## Views

The workshop has one path. The issue analyst is an agentic workflow (gh-aw, with gh-aw model routing because gh-aw does not support Copilot Fusion) and the weekly report is a Copilot automation that uses Copilot Fusion.

| View | What it shows |
| --- | --- |
| Guide | Every step of every lesson, with progress saved in `.sdlc-progress.json` in your checkout (git-ignored). **Resume workshop** opens the first unfinished step. |
| Doctor | Read-only setup checks with color-coded counts for the displayed groups: blockers, expected later, reported limits, and checks to verify manually. In personal repositories, the optional GitHub Code Quality check is marked not applicable. |
| Flow | Pin one issue in your checkout and follow the current actor, linked PR, PR checks and Pages deployment. Use the app's issue/PR shortcuts or GitHub links. |
| Simulate | Plays the whole flow without touching GitHub. The analyst runs as the issue-analyst agentic workflow. Assignment always waits for a person. Scenarios: success, needs more information, changes requested, deploy failed and rolled back, and a prompt injection in an issue. |

## Actions for Copilot

Copilot can drive the canvas for you. You can ask, for example, "tick step analyse.3" or "run the doctor".

| Action | What it does |
| --- | --- |
| `show_view` | Switch between the four views |
| `set_optional` | Include or leave out the optional security lesson |
| `select_lesson` | Open a lesson, for example `analyse`, `assign`, `review`, `deploy`, `operate`, `security` |
| `resume` | Return to Guide and locate the first unfinished step |
| `mark_step` | Tick or untick a step, for example `analyse.3`. Copilot should do this only after you did and verified the step |
| `get_progress` | Steps done, percent, per-lesson counts and the next step |
| `run_doctor` | Run the read-only doctor and return the summary |
| `refresh_flow` | Read one issue and its pull request and return the stage statuses. With no issue specified, use the pin, current selection, or latest issue the flow has touched, in that order |
| `set_scenario`, `playback` | Choose and control a simulation |
| `get_state` | Return the current view, progress, last doctor and flow results |

## Safety

- The canvas never writes to GitHub. The doctor and the flow tracker only read.
- App-navigation buttons ask Copilot to open the selected issue or PR; they don't start an agent session or modify the item. The Review exercise asks for evidence only. People still decide whether to assign, approve, or merge.
- The server listens on `127.0.0.1` only, checks the `Host` and `Origin` headers, and sends a Content Security Policy. The page can call only the allow-listed actions. `get_progress` and `get_state` are available to Copilot only.
- No token is stored or shown. `gh` supplies the credentials.

## Files

- `extension.json` and `extension.mjs`: the declaration and the wiring.
- `server.mjs`, `panel.mjs`: the loopback server and the state it serves.
- `exec.mjs`: runs the workshop scripts with `node` from PATH.
- `simulation.mjs`: the simulated flow.
- `assets/`: the page (`index.html`, `app.js`, `markdown.js`, `style.css`) and `primer.css`.

## Style

The page uses [Primer](https://primer.style/), GitHub's design system: its color tokens, typography, buttons, forms, boxes, labels, flash messages, tabs and progress bar. The panel's Content Security Policy allows only local files, so `assets/primer.css` is a copy of the Primer CSS packages (MIT license, notice at the top of the file). It follows the app's light or dark theme through the `data-color-mode` attribute the app sets on the page. `style.css` holds only the layout, written with Primer tokens.

Maintainers rebuild `primer.css` from the pinned npm packages with `npm run canvas:primer`. It downloads the packages with `npm pack`, so it needs network access. Change the versions in `scripts/workshop/vendor-primer.mjs`.

The canvas reads the flow from `scripts/workshop/flow.mjs` and the lessons from `docs/`, so it never drifts from the docs.
