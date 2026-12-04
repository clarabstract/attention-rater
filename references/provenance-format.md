# Provenance record

Every skill that writes reviewable items records each item's origin **when it writes the item**. Nobody reconstructs it later from chat. The attention rater reads it to judge "already decided".

## Where it lives

| Writer | File | Keyed by |
| --- | --- | --- |
| solution-planner | `review/provenance.yaml` in the solution folder | the item's reference from `spec/`, such as `requirements.bookings.no-overlap` or `solution-spec.components.booking-store` |
| spec-component | `review/provenance.yaml` at the package root | export name for a library; entity or operation path for a service |
| code (later) | not decided | |

The planner's file is committed with the plan and kept after approval. It is never copied into a package: it's planner prose, and the slice copy takes only statements. The package's file is committed with the package spec.

Remove an entry when its item is removed, so the file doesn't go stale.

## Entries

YAML, one entry per item.

| Origin | Means | Fields |
| --- | --- | --- |
| `told` | The person decided this | `quote`: a short quote of their words (required). `date`: YYYY-MM-DD |
| `built-on` | The agent extended a decision | `on`: the key of the entry it builds on. `added`: what the agent added, in one line |
| `own` | The agent decided alone | nothing more |
| `from-solution` | (spec-component only) It follows from the plan's slices alone | `requirements`: a list of the slice requirement keys it comes from, such as `room-booking:requirements.bookings.no-overlap` |
| `specialist` | A specialist decided it (**proposed**, see below) | `specialist`: the name from the reviewer profile. `decision`: one line. `date` |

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

**The quote is required for `told`.** The record is the writing agent reporting on itself, and an agent can claim `told` for something it actually extended. The quote is what lets the rater check the item doesn't go beyond it. Keep it short: the words that carry the decision.

A `told` entry can also come from the review page: when the reviewer corrects "already decided" to yes and confirms a quote the writing skill found, or types where they decided it. The page's adapter writes that entry, not an agent.

`from-solution` cites requirement keys only, never statement text or cases. Keys are allowed across the plan/package line.

## Proposed: `specialist`

Not agreed yet (see the design's Open section). The default here is easy to change: an entry like

```yaml
requirements.access.session-expiry:
  origin: specialist
  specialist: security
  decision: sessions expire after 12 hours idle, refresh tokens rotate
  date: 2026-12-06
```

The rater judges the specialist's decision for uncertainty the same way it judges a writing agent.

## Specialist couldn't decide

A specialist that looked and couldn't decide adds a `specialist-review` block to the item's existing entry. The origin doesn't change, because nobody decided anything.

```yaml
requirements.access.session-expiry:
  origin: own
  specialist-review:
    specialist: security
    outcome: cant-decide
    why: depends on how long people stay signed in on shared machines
    date: 2026-12-06
```

`why` is one line, without case text. The rater copies it into the ratings file, and the item comes back to the reviewer as Review, so the page can show "the specialist looked and couldn't decide" instead of "waiting for the specialist". If the specialist later decides, replace the entry with a `specialist` one.
