---
applyTo: "site/**"
---

- `site/board.js` has no DOM access and no side effects outside the board object it returns.
- `site/app.js` renders and wires events; it never decides rules.
- Keep the page keyboard-friendly: buttons are `<button>`, inputs have labels, focus stays visible.
- Do not edit `site/version.json`: the deploy workflow stamps it.
