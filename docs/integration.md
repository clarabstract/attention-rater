# Wiring it in

What other skills and packages need before attention-rater is used. Written 2026-12-04. **Done the same day**, except where marked below: review-viewer v0.4.0 to v0.4.4 (level pill, factor popup, corrections, `calibrate`, the Detail control on the component page), solution-planner and spec-component read `review/attention.json` and pass the rule and log module to the page through `loadRater` (the `ATTENTION_RATER_DIR` environment variable, or the `attention-rater` folder beside the skill), and the skills' docs describe the provenance record, the rater run, specialist routing, calibration and misses.

Done 2026-12-08 in review-viewer v0.5.0 (unreviewed): the "already decided, find where I said it" flow (a `find-decision` question to the skill's answerer, a proposed quote the reviewer confirms or their own typed words, then a `told` entry written to the provenance record and `decided` corrected to yes) and reviewer settings on the page (who the review is for, saved in review-viewer's settings file; their profile, editable; their calibration log counts). Both were driven in headless Edge on a stub page. Not done: a real end-to-end run on a plan or package. Choices made while wiring: item-level entries in the planner's `attention` list are removed (line flags and notes' own levels stay); unrated items show at normal with no pill; the viewer gets the rule from the calling skill, not as a dependency, because this repo is private.

## solution-planner

1. **Write the provenance record.** `review/provenance.yaml` in the solution folder, an entry per item when the item is written, in [../references/provenance-format.md](../references/provenance-format.md). Remove entries with their items. Committed with the plan, never copied into packages (the slice scripts already copy only statements).
2. **Run the rater as a subagent** before presenting the plan (step 9), passing the item list, the provenance record, the plan's `stakes`, the reviewers root and reviewer, and `review/attention.json` as output. Re-run it on changed items when the plan is revised.
3. **Route specialist items.** For items routed to a specialist, the orchestrator starts a specialist review thread; its decision goes into the provenance record as `specialist`, then `mark-decided.mjs` marks each item it decided, and the rater runs again only on what it handed back or what now says more than was decided.
4. **presentation-format.md, Attention section:** levels come from the ratings file, not the `attention` list. Skip becomes the default instead of normal, and the "roughly one in seven" guidance goes. Decide whether the `attention` list stays as a manual override or is removed; I'd remove it, since a hand-set level bypasses the rule and the log.
5. **Applying answers:** when `answers.yaml` has `factors` corrections, log them with the viewer's `calibrate` command before removing the entries.

## spec-component

1. The provenance record is already in its draft SKILL.md. Nothing to change there.
2. **Run the rater as a subagent** in step 6, with the package folder only. The rater must not read outside the package.

## review-viewer package

1. **Import the rule, don't copy it.** The adapter passes `rate` from `scripts/rule.mjs` (`adapter.attention.rate`), as the viewer design's open question 9 proposes. How the package gets the file (git dependency on this repo at a tag, or the skill passing its own path) is for the viewer work to choose.
2. **Read `review/attention.json`** into each target's `attention`. The shape matches the viewer design's `Attention` type. One addition: an item can carry `specialistReview` (the specialist looked and couldn't decide, with a one-line reason). Show it in the popup next to the route, so "couldn't decide" reads differently from "waiting for the specialist".
3. **`calibrate` writes lines through `scripts/calibration-log.mjs`** (`correctionEntry`, `appendEntries`), so the log has one format owner.
4. Today's page draws review / maybe / skip as high / normal / low (`PAGE_LEVEL` in `rule.mjs`).

## project-orchestrator

Its "Review attention" section already points at this skill. One leftover: `changes-for-other-skills.md` item 2, 4 and 6 still describe the old scoring (impact × uncertainty × reviewer leverage) and the worth-it/waste taps. Replace them with a pointer to this file.

## Release

Not published as a release. When it's wired in, build a `dist/attention-rater.zip` the way solution-planner does, and tag v0.1.
