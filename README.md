# Attention rater skill

> **Status:** written by an AI coding agent from an agreed design and not yet reviewed by a person. Used by solution-planner and spec-component. See [AI-DECLARATION.md](AI-DECLARATION.md).

An agent skill that decides which items of a plan, a component's contract or a list of a reviewer's findings a named reviewer should look at. It rates each item on four factors (already decided, agent uncertainty, impact if wrong, reviewer leverage) and a fixed rule turns those into Review, Maybe or Skip. Skip is the default.

It's meant to run as an independent subagent from a skill that writes reviewable items, such as [solution-planner](https://github.com/clarabstract/solution-planner).

- [SKILL.md](SKILL.md): what the rater does
- [docs/design.md](docs/design.md): the design and why
- [references/](references/): the provenance record, ratings file and calibration log formats
- [scripts/](scripts/): the rule as a pure function, a ratings checker, a script that marks an item decided, and a calibration log writer. Node 20 or later. Only the one that marks an item decided has a dependency (`npm install` in `scripts/`). Tests: `node --test` in `scripts/`

## Configuration

Reviewer profiles and calibration logs live outside the skill, in `<reviewers-root>/<reviewer>/`. Pass `--reviewers-root` and `--reviewer`, or set `REVIEWERS_ROOT` and `REVIEWER`. There are no default paths.

## Install

Clone it into your agent's skills folder, keeping the folder name `attention-rater`. The skill follows the [Agent Skills format](https://agentskills.io/specification).
