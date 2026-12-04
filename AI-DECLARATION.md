---
version: "0.1.2"
level: auto
processes:
  design: copilot
  implementation: auto
  testing: auto
  documentation: auto
---

This format is based on [AI-DECLARATION.md](https://ai-declaration.md/en/0.1.2).

## Notes

- The design (`docs/design.md`) was worked out with the author in discussion and agreed by her. Everything else, `SKILL.md`, `references/`, `scripts/` and the other files in `docs/`, was written by Claude, an AI coding agent, in one unattended session, and has not been read by the author.
- Every commit of that work is authored by Claude.
- What checks exist: automated tests in `scripts/test`, including the 15 example ratings the rule was derived from.
- What doesn't: no human review, and the skill hasn't been run on a real plan.
