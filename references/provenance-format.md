# Provenance record

Every skill that writes reviewable items records each item's origin **when it writes the item**. Nobody reconstructs it later from chat. The attention rater reads it to judge "already decided".

## Where it lives

| Writer | File | Keyed by |
| --- | --- | --- |
| solution-planner | `review/provenance.yaml` in the solution folder | the item's reference from `spec/`, such as `requirements.bookings.no-overlap` or `solution-spec.components.booking-store`; a note in the presentation is `notes.<key>` |
| spec-component | `review/provenance.yaml` at the package root | export name for a library; entity or operation path for a service; `<section>.<name>` for a script or a skill, such as `exit-codes.2` or `promises.confirms-title`; an item's path in `spec/ui.yaml` or `spec/workflow.yaml` for a UI or a workflow |
| whoever applies a finding's decision in a package | the package's `review/findings-provenance.yaml` while the finding is open, then its `review/provenance.yaml` | `finding:<id>`, the finding's id in `review/findings.yaml` (see [Findings](#findings)) |
| code (later) | not decided | |

The planner's file is committed with the plan and kept after approval. It is never copied into a package: it's planner prose, and the slice copy takes only statements. The package's file is committed with the package spec.

Committing is the job of the skill that writes the record, never of the review page or of the rater. Each of the two has its own script for it, which commits review records and nothing else: spec-component's `scripts/commit-records.mjs` for a package, and solution-planner's `scripts/commit-records.mjs` for a plan. Each script says at its top which files those are, and what it holds back. The skill runs its script before a review starts and each time a review's answers are applied (the page writes a confirmed decision into the record as a `told` entry and leaves it uncommitted). On approval the skill commits the records together with the plan or contract.

Remove an entry when its item is removed, so the file doesn't go stale.

## Entries

YAML, one entry per item.

| Origin | Means | Fields |
| --- | --- | --- |
| `told` | The person decided this | `quote`: a short quote of their words (required). `date`: YYYY-MM-DD, the day in UTC |
| `built-on` | The agent extended a decision | `on`: the key of the entry it builds on. `added`: what the agent added, in one line |
| `own` | The agent decided it, or part of it, alone | `added` (spec-component): what the agent decided, in one line, when the rest of the item comes from its requirements |
| `from-solution` | (spec-component only) It says nothing beyond the plan's slices | `requirements`: a list of the slice requirement keys it comes from, such as `room-booking:requirements.bookings.no-overlap` |
| `specialist` | A specialist decided it (see below) | `specialist`: the name from the reviewer profile. The security specialist's contains "security", which is how scripts tell. `decision`: one line, at most 200 characters, because `mark-decided.mjs` copies it into the ratings and refuses a longer one. `why`: one line. `checked`: a list of what it looked at. `date`, as for `told` |

Every date in the record is the day in UTC (`node -p "new Date().toISOString().slice(0, 10)"`), as in the reviewer's calibration log: `mark-decided.mjs` compares the two to see which came first.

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

An `own` or `built-on` entry in a package also has `title` (the decision in at most ten words), `gets`, `costs` and `alternative` (`text`, `gets`, `costs`) when the reviewer is asked to look at it: what the choice buys them, what it costs them, and the closest alternative in the same terms. spec-component's SKILL.md says how to write them. A plan's choices have them in the presentation's note instead.

For a plan's note, `background` can hold how the choice came about: the finding or review behind it, and options that were refused and why. The page doesn't show it. Whoever answers the reviewer's questions reads it here.

**The quote is required for `told`.** The record is the writing agent reporting on itself, and an agent can claim `told` for something it actually extended. The quote is what lets the rater check the item doesn't go beyond it. An entry without one counts as `own`, decided by nobody but the agent. Keep it short: the words that carry the decision.

A `told` entry can also come from the review page: when the reviewer corrects "already decided" to yes and confirms a quote the writing skill found, or types where they decided it. The page's adapter writes that entry, not an agent. On a finding it also has `of`, the wording they decided on (see [Findings](#findings)).

The page never drops a decision already on record when it writes that entry. If the item had a `specialist` entry, the specialist's fields move into a `specialist-review` block on the told entry, with `outcome: decided`:

```yaml
requirements.access.session-expiry:
  origin: told
  quote: "12 hours idle is fine"
  date: 2026-12-14
  specialist-review:
    specialist: security
    outcome: decided
    decision: sessions expire after 12 hours idle, refresh tokens rotate
    why: shared machines make a longer session the likeliest way in
    checked:
      - requirements.access.session-expiry
    date: 2026-12-06
```

`decided` means the specialist had decided the item before the reviewer recorded their own decision. It doesn't say the two agree: where they conflict, the reviewer's words win. The test cases that follow from the security specialist's `decision` are still a test specialist's to check, and the rest are the reviewer's ([whose a requirement is](../SKILL.md#test-cases)). So keep the `decision` in the block. A `needs-approval` or `agrees` block stays as it was. On a finding (`finding:<id>`), a `needs-approval` block becomes `decided` too: the reviewer has decided it themselves, so nothing is left to approve. A `cant-decide` block with a `decision` (the specialist decided its own part, and the reviewer now the rest) becomes `decided` as well. One without a `decision` goes, because the reviewer's decision settles it. If the item already has a `told` entry with a different quote, the page refuses, and the entry stays as it is.

`from-solution` cites requirement keys only, never statement text or cases. Keys are allowed across the plan/package line.

## Specialist

The reviewer's way to audit a decision they weren't asked about, so it says why and what was checked:

```yaml
requirements.access.session-expiry:
  origin: specialist
  specialist: security
  decision: sessions expire after 12 hours idle, refresh tokens rotate
  why: shared machines make a longer session the likeliest way in
  checked:
    - requirements.access.session-expiry
    - solution-spec.components.account-service
  date: 2026-12-06
```

Only for an item where nothing that is always the reviewer's is left undecided. In a mixed one the specialist decides its own half and hands back the rest ([below](#specialist-couldnt-decide)).

`decision`, `why` and `checked` never hold case text. `checked` lists references, or `path:line` relative to the folder under review.

It replaces the item's entry, except a `told` one: a specialist never overrules the reviewer. A `told` entry keeps its quote and gets a `specialist-review` block with `outcome: agrees` (and `why`, `checked` and `date`), or `cant-decide` as below when the specialist disagrees.

The rater judges the specialist's decision for uncertainty the same way it judges a writing agent.

## Cases checked

When a [test specialist](../SKILL.md#test-cases) is satisfied with the test cases of a requirement that the security specialist decided or agreed with, or of its half of one, the planner adds a `cases-checked` block to the requirement's entry, whatever its origin. It says nothing about the requirement itself, and the rater ignores it.

```yaml
requirements.access.session-expiry:
  origin: specialist
  specialist: security
  decision: sessions expire after 12 hours idle, refresh tokens rotate
  why: shared machines make a longer session the likeliest way in
  date: 2026-12-06
  cases-checked:
    by: test-adequacy
    outcome: corrected
    of: 4gitJDxBLrw3UyVv
    date: 2026-12-07
```

`by` is the test specialist's name, never the specialist that decided the requirement, or `reviewer` when the reviewer settled the cases. With `by: reviewer` the block also has `quote`: what they said, in their words, short and without case text. A `cases-checked` block that names the reviewer and quotes nothing is only an agent's claim. `outcome` is `adequate` (nothing needed changing) or `corrected`. `of` is the sum of the wording and cases that were checked, as solution-planner's `scripts/unchecked-cases.mjs` prints it: once either changes, the check no longer counts. The block never says what was weak or what a case holds.

```yaml
  cases-checked:
    by: reviewer
    quote: "fine as they are now"
    outcome: adequate
    of: 4gitJDxBLrw3UyVv
    date: 2026-12-07
```

### Handed back after the third look

When the cases are still weak after the third look, and the specialist that decided the requirement hands it back instead of rewording it, nobody has decided it any more. An entry with origin `specialist` becomes `own`. A `told` one stays `told`, with its quote. Either way it has a `specialist-review` block with `outcome: cant-decide` ([below](#specialist-couldnt-decide)), whose `why` says that no cases could be settled for the statement, and never what was weak. It has no `cases-checked` block until the cases are settled:

```yaml
requirements.access.session-expiry:
  origin: own
  specialist-review:
    specialist: security
    outcome: cant-decide
    why: no cases could be settled for the statement as it is worded
    date: 2026-12-08
```

The item is rated again, comes back as Review, and the reviewer settles it. Their decision is a `told` entry like any other, and a `cases-checked` block with `by: reviewer` says what they settled about the cases.

## Findings

A decision on a reviewer's finding is recorded like one on an item, under `finding:<id>`, in `review/findings-provenance.yaml`. Only a decision gets an entry: the person's words (`told`), the decision of a specialist that decides alone (`specialist`), or a `specialist-review` block on an `own` entry: `needs-approval` for any other specialist's decision, `cant-decide` when it handed the finding back. A finding with a `specialist` entry goes ahead without the reviewer, so never write one for a specialist that doesn't decide alone. The reviewer's profile is what says so (its Specialists table), and the page checks it there by `specialist`, the name in that table (with or without its "Specialist agent:"): any other name waits for the reviewer's approval. A finding nobody decided has none.

```yaml
finding:confirm-cancelled:
  origin: specialist
  specialist: security
  decision: upheld; refuse to confirm a cancelled booking
  why: a cancelled slot may already be someone else's
  checked:
    - src/operations/confirm-booking.ts:31
  date: 2026-12-06
  of: IJX8knsL8cvgz1LW
```

`of` is the sum of the finding's wording, as the `findings` command prints it (`[of IJX8knsL8cvgz1LW]`). An id can come back with other words, and a decision counts only for the words it was made on: an entry without `of`, or with another, counts for nothing, and the command and the page say so. A `specialist-review` block's entry needs it too. So does the reviewer's own decision (`told`), which the page writes with its `of`: one without it, or made on other words, is no instruction to whoever fixes the finding. When the page writes a `told` entry over one with a `specialist-review` block, the `of` that entry had moves into the block, which it is about. Put an `of` in the block, too, when you add one to a `told` entry. `decision` says whether the finding is upheld and what to do, so whoever fixes it needs nothing else. Who decided, what and why goes here and nowhere else: never in the finding's outcome, which says only what changed. A specialist's decision needs no new rating: the page and the `findings` command read it from here. Remove the entry once the finding is gone from the list. `review/findings-provenance.yaml` is ignored by git, because it can show a weakness that's still there. Once the finding's outcome is fixed or moot, spec-component's `commit-records.mjs` moves the entry to `review/provenance.yaml` and commits it: never move it by hand.

## What made a plan change

When the planner changes an item because of a finding, the item's entry, whatever its origin, also says which:

```yaml
requirements.list.page-size:
  origin: told
  quote: "25 is fine"
  date: 2026-12-06
  because:
    finding: page-size-default-unowned
    package: graphql-command-runner
```

The finding itself is deleted once the plan is approved, so this is all that's left of it. A later change to the item for another reason replaces or removes it.

## Specialist decided, not approved yet

A specialist's decision is normally recorded as above at once, and one that decides alone needs nobody's approval. When something does hold it for the reviewer (it's a security fix that [changes what people can do or notice](../SKILL.md#is-the-fix-worth-it), they asked to approve it, or a permission check refused the edit that records it), don't leave the record silent: the review page would say the specialist hasn't reviewed the item. Add a `specialist-review` block to the item's existing entry. The origin, and so the item's rating, doesn't change.

```yaml
requirements.access.session-expiry:
  origin: own
  specialist-review:
    specialist: security
    outcome: needs-approval
    decision: sessions expire after 12 hours idle, refresh tokens rotate
    why: shared machines make a longer session the likeliest way in
    date: 2026-12-06
```

For such a fix, `why` names the danger and says why the trade-off reviewer found it worth what it changes for people.

Once the reviewer approves, replace the entry with a `told` one that quotes their approval and keeps this block, its `decision` included, with `outcome: decided`, and mark the item decided (`scripts/mark-decided.mjs`).

## Specialist couldn't decide

When a specialist looked and couldn't decide, the caller adds a `specialist-review` block to the item's existing entry. The origin doesn't change, because nobody decided anything.

```yaml
requirements.access.session-expiry:
  origin: own
  specialist-review:
    specialist: security
    outcome: cant-decide
    why: depends on how long people stay signed in on shared machines
    date: 2026-12-06
```

`why` is one line, without case text. The rater copies it into the ratings file, and the item comes back to the reviewer, as Review unless the block has a `decision` (below), so the page can show that the specialist reviewed it and couldn't decide, instead of that it hasn't reviewed it yet. The page reads this file, so it shows as soon as the block is written. Only the reviewer's own decision settles it, as a `told` entry: a `specialist` one doesn't, and `mark-decided.mjs` refuses it. If the item changes so that nothing of the reviewer's is left in it, remove the block and have the item rated afresh.

When the item is mixed and the specialist decided its own half, the block also has `decision`, which says what it decided, and `why` says what is left. Only what is left is rated, agent uncertainty as usual, so it can come out as Maybe or Skip:

```yaml
requirements.bookings.change-or-cancel:
  origin: own
  specialist-review:
    specialist: security
    outcome: cant-decide
    decision: only the person who made a booking may change or cancel it
    why: how late people may cancel is a product choice
    date: 2026-12-06
```

Once the reviewer has decided the rest, keep the specialist's half beside their `told` entry, as a `specialist-review` block with `outcome: decided` and that `decision`. The review page writes it that way. It drops a `cant-decide` block without a `decision`, which the reviewer's own decision settles. Whoever writes the `told` entry by hand keeps the specialist's half the same way. Without it nobody checks the test cases that follow from the specialist's half: a test specialist takes those, and the reviewer the ones that follow from their own.
