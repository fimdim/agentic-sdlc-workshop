---
applyTo: "tests/**"
---

- Use `node:test` and `node:assert/strict`. No test libraries.
- Test pure logic through `site/board.js`, not through the DOM.
- One behavior per test, named after the behavior ("rejects a blank title").
- A bug fix needs a test that fails before the fix.
