# Attention rater: design

Status: agreed in discussion with Clara on 2026-12-03 (Vancouver time). Built since. What it left open, and the parts marked **Proposed** below, were settled on 2026-12-04: see [open-items.md](open-items.md). Where this and SKILL.md or `references/` differ, those are right.

## What it is

An independent agent that decides which items a person reviews. It rates plan items (solution-planner), component spec items (spec-component) and, later, code. It rates for one named reviewer, using that reviewer's profile and calibration log.

**Where it lives: its own skill, `attention-rater`.** It isn't part of solution-planner, because spec-component uses it too. The rating rules, the provenance format and the calibration log format live in this skill. The page parts (the pill, the popup, writing corrections to the log) live in the shared review viewer package (see `review-viewer-design.md`, which already includes them). The rule itself ships from this skill as a small function module that each skill passes to the viewer through its adapter, so the viewer never has its own copy of the rule. Each skill that writes reviewable items keeps its own provenance record and runs the rater as a subagent.

## The four factors

| Factor | Meaning | Where the value comes from |
| --- | --- | --- |
| **Already decided** | The item goes no further than a decision the person made. Values: yes / partly / no. | The provenance record of the skill that wrote the item (below). The rater checks the item against the quoted decision. |
| **Agent uncertainty** | How unsure the agent was about the item: does it actually know what to do here? | Judged by the rater itself, never taken from the writing agent's word. Signs: no source for the choice, a guess stated as fact, a reasonable alternative nobody mentioned. Agents are more often wrongly confident than openly unsure, so the rater looks for those signs actively. |
| **Impact if wrong** | How costly or hard to undo a mistake would be, at this plan's stakes. | The rater's judgement. |
| **Reviewer leverage** | How much this reviewer's review adds. | The reviewer profile: functionality, usability and product design whatever it says, what its "Always mine" section adds, and their specialties. Security decisions are theirs too, whatever it says, unless the security specialist decides alone and has the item. That takes only the security half: reviewer leverage is lowered only when nothing in the item that is always theirs is still undecided. |

Always write "reviewer leverage" in full, never just "leverage".

## The rule

Checked top to bottom. The first step that applies wins.

1. **Already decided, exact match:** the item goes no further than a decision the person made. **Skip.**
2. **Agent uncertainty high:** someone has to decide, whatever the impact or reviewer leverage.
   - If the reviewer profile names a specialist (agent or person) whose specialties fit the item better than the reviewer's, it goes to that specialist first.
   - If the specialist decides, the decision is recorded as the specialist's, and the item's level is worked out again from step 1 with that decision (`mark-decided.mjs`, no new rating). Whatever in the item is always the reviewer's still goes to them, also when the specialist decides alone (next point).
   - A specialist the profile marks as **deciding alone** is the whole review of what is in its area, who may see or do what included for security, and nothing in that waits for the reviewer (Clara, 9 Dec). In a mixed item, reviewer leverage stays high, the specialist decides its half, and it hands the reviewer's half back (added 28 Dec). Otherwise it hands back only a product or policy choice its area doesn't settle, or a conflict it can't resolve. See "Specialist review" in SKILL.md.
   - If there's no such specialist, or the specialist can't decide, it's **Review** for the reviewer, even outside their specialties. The reviewer is where it ends up.
3. **Agent uncertainty medium:** **Review** if reviewer leverage is high, otherwise **Maybe**.
4. **Agent uncertainty low:** **Review** if impact is high *and* reviewer leverage is high. **Maybe** if impact is medium and reviewer leverage is high. Otherwise **Skip**.

- Anything the agent added on top of a decision (origin `built-on`) is rated as new, from step 2 down. Only the added part counts.
- There's no cap on how many items are Review. A cap would hide things the agent genuinely doesn't know.
- Skip is the default. Most items should be Skip: the goal is the smallest review surface that still catches what matters.
- **Skip doesn't wait.** Skip items go ahead without the reviewer. If every item is Skip, nothing waits for them.
- **Earlier decisions count.** Step 1 covers decisions the person made in an earlier plan or spec too, as long as the provenance record quotes them. An exact match is Skip; it isn't asked again.
- **Provisional defaults.** When the reviewer is away, an item rated low impact and low agent uncertainty can go ahead on the agent's proposal, recorded as `own` and marked provisional. Overruling it later costs rework on whatever was built on it, so this never applies to anything rated higher.
- A test specialist the profile marks `Cases only` settles the test cases of what the security specialist has decided or agreed with, its half of a requirement the reviewer also decided included, and nothing else. A failed case is settled by the specialists only where it follows from that, and otherwise by the reviewer. Cases aren't rated items, so the rule never sees them. See "Test cases" in SKILL.md.
- Security: if the reviewer profile names a security specialist that decides alone, the item routes to it, and it decides everything about security in it, who may do what included. Functionality, usability and product design in the same item stay the reviewer's. Otherwise the whole item is the reviewer's, with `specialist: null`, and is rated by this rule like anything else. No other specialist settles anything about security, not even one that decides alone in its own area: without a security specialist that decides alone, it's the reviewer's.

The rule was derived from Clara rating 15 example items. It fits all 15, but it was written to fit them, so the calibration log is what really tests it.

## Levels on the page

| Level | Shown as | On the page |
| --- | --- | --- |
| Review | today's `high` | Marked, listed first in the strip at the top |
| Maybe | today's `normal` | One line, the rest a click away. It means "close call". |
| Skip | today's `low` | Folded into a count such as "12 routine items" that opens on demand. Lines inside a component are dimmed, never hidden. |

Change from today: `normal` stops being the default for "everything else". The rule's default is Skip.

## Seeing and correcting a rating

- Each item shows a pill with its level.
- Clicking the pill opens a popup listing the four factors. Each shows its value and the rater's one line of reasoning, so the reviewer sees why before changing anything. No round trip to an agent is needed.
- Clicking a factor lets the reviewer change it: high / medium / low, or yes / partly / no for already decided. The item re-rates from the rule.
- **Agent uncertainty is shown but can't be changed.** It describes the agent's position, so the reviewer can't make it wrong. When it was misjudged, that shows up as a miss.
- **Already decided, corrected to yes** (the rater didn't find a decision the reviewer says they made): the writing skill searches for where the reviewer said it. The planner can, because its review answerer already reads the planning session's transcript, and the review page already talks to it. The answerer stays read-only: if it finds the decision, it proposes the quote on the page, and the `told` entry is saved only when the reviewer clicks to confirm it. The item then re-rates. If it finds nothing, it asks the reviewer on the page where they said it. The reviewer can also just decide it there, which makes it `told` from then on. If neither turns it up, it wasn't decided.
- **Already decided, corrected to no** (the rater claimed a decision the reviewer didn't mean): the popup already shows the origin and quote. The reviewer confirms that's not what they meant.

The rater itself never reads chat. Only the writing skill searches its own transcript, and only for this one case.

As built (review-viewer v0.5.0): the search is a question of kind `find-decision` on the item, answered like any question; the review-viewer's wake script forks the planning session for it, or gives a new read-only session the session's transcript to search, and never sends it to the warm answerer. The `told` entry is written by the review server when the reviewer confirms, not by an agent.

## Provenance record

Every skill that writes reviewable items records each item's origin when it writes the item. Nobody reconstructs it later from chat logs.

| Origin | Means | Records |
| --- | --- | --- |
| `told` | The person decided this | A short quote of their words, and the date |
| `built-on` | The agent extended a `told` decision | Which decision it builds on, and what the agent added |
| `own` | The agent decided it, or part of it, alone | In a spec, what it added when the rest comes from the plan |
| `from-solution` | (spec-component only) It comes from the plan | The slice requirement's key, such as `room-booking:requirements.bookings.no-overlap` |

The quote is required for `told`, because the record is the agent reporting on itself, and an agent can claim `told` for something it actually extended. The quote is what lets the rater check that the item doesn't go beyond it.

- **Plans:** solution-planner keeps the record in the solution folder. It's committed with the plan and kept after approval. Entries are removed along with their items, so it doesn't go stale. It is never copied into packages: it's planner prose, and the information rules keep that on the plan side.
- **Specs:** spec-component keeps its own record in the package, in the same format. `from-solution` cites requirement keys only, and keys are allowed across the plan/package line. It lives at `review/provenance.yaml` in the package root, the same path as the planner's, and never in `spec/`. It's keyed by item: the export name for a library, or the entity or operation path for a service. The spec agent's provisional choices go in as `own` entries, and the reviewer's tick marks each one decided (Clara, 4 Dec).
- **Code:** the same, one layer down. `told` can cite a spec item.

**Proposed** location and shape for plans, `review/provenance.yaml`, keyed by item reference:

```yaml
requirements.bookings.no-overlap:
  origin: told
  quote: "no double booking"
  date: 2026-12-02
requirements.bookings.recurring-clash:
  origin: built-on
  on: requirements.bookings.no-overlap
  added: a recurring series is rejected whole if one occurrence clashes
solution-spec.components.booking-store:
  origin: own
```

## Calibration log

`<reviewers-root>/<reviewer>/calibration.jsonl`: append-only, read on every rater run. Item references only, never case text.

It holds two kinds of entry:

1. **Correction:** the reviewer changed a factor. The entry records the date, the solution or package, the skill, the item, the factor, the old and new values, the rater's one line of reasoning, and the level before and after. Keeping the reasoning lets later runs spot patterns, such as "keeps overrating impact on UI copy".
2. **Miss:** an acceptance failure, finding or bug traced to an item rated below Review. It's written by whichever thread traces it, as today.

Silence means the rater was right. There are no "worth it" or "waste" taps and no override entries. The reviewer never spends time confirming correct ratings. The cost: a Review item skipped without a correction leaves no trace.

**Proposed** correction line:

```json
{"date":"2026-12-05","scope":"room-booking","skill":"solution-planner","item":"requirements.bookings.recurring-clash","kind":"correction","factor":"impact","from":"high","to":"medium","why":"recurring bookings are rare at this stakes level","level":{"from":"review","to":"maybe"}}
```

## Changes this needs elsewhere

Listed for later. None made.

- **project-orchestrator SKILL.md, "Review attention":** replace the scoring and calibration text with a pointer to this skill. The old text: impact × uncertainty × leverage, "functionality always goes to the person", and verdict / miss / override entries.
- **Reviewer profile** (`data/reviewers/clara/profile.md`): the row "Anything else outside the specialties: nobody extra" conflicts with step 2. Anything the agent doesn't know goes to a better-fitting specialist if the profile names one, and otherwise to the reviewer. The specialist table then serves two purposes: routing security mechanisms, and taking high-uncertainty items in its area.
- **review-viewer design:** done in that thread on 2026-12-03. Corrections are stored in `answers.yaml` as a `factors` field. `calibrate` logs the net change per factor when answers are applied.
- **solution-planner:** write the provenance record. Run the rater as a subagent. In presentation-format.md, change the Attention section: Skip becomes the default, and the "roughly one in seven" guidance goes.
- **spec-component:** write its own provenance record, with `from-solution` origins. Run the rater.

## Open

- How a specialist agent records its decision so the rater can treat it as decided. Probably a provenance origin of its own, such as `specialist`, naming the specialist and its reasoning.
- How a specialist says "can't decide": agreed that the rater judges the specialist's answer for uncertainty, the same way it judges the writing agent. Only the recording format is still open.

- The skill's name, and whether it gets its own repo like the others.
- Where the rater writes its ratings for the viewer to read: in presentation.yaml as today's `level`, or in a file of its own with the four factors and their reasons. **Proposed:** a file of its own, since the popup needs every factor's value and reason.
