# Open items in v0

What v0 picked where the design left something open, and what still needs Clara. Written 2026-12-04. Clara agreed to all six defaults below on 2026-12-04.

## Defaults picked (agreed 2026-12-04)

1. **Where ratings are written:** `review/attention.json` in the folder under review, its own file rather than `level` in presentation.yaml, as the design proposed. JSON so the scripts need no YAML library. Recommendation: keep it. Changing to YAML later costs one dependency.

2. **How a specialist records a decision:** a provenance origin `specialist`, with the specialist's name, a one-line decision and the date. The rater then judges it like any decision: `yes` if the item goes no further, `partly` otherwise. Recommendation: keep it. It's what the design guessed at.

3. **How a specialist says "can't decide":** a `specialist-review` block on the item's provenance entry, with `outcome: cant-decide` and a one-line reason (added 2026-12-04 at Clara's request). The item goes back to the reviewer as Review (since 2026-12-29, one whose block has a `decision` is rated on the reviewer's half alone), and the ratings file carries the reason, so the page can tell "couldn't decide" from "hasn't looked yet".

4. **Miss entries in the calibration log:** the design names them but gives no fields. Picked: `level` (maybe or skip), `source` (acceptance, finding or bug) and `what` (one line). Recommendation: keep it.

5. **Specialist on an already-decided item:** an item in a specialist's area keeps its route to the specialist even when the reviewer decided it (step 1, Skip for the reviewer). The profile says those areas go to the specialist "always". Recommendation: keep it; tell me if a decision of yours should stop the specialist seeing it.

6. **Reason checks:** reasons longer than 200 characters, on more than one line, or reading like a Given/When/Then case are refused by the scripts. It's a guard, not proof that no case text leaks.

## Settled since the design was written

- The skill's name is `attention-rater`, in its own repo.
- spec-component's provenance record is `review/provenance.yaml` at the package root, keyed by export name for libraries and entity or operation path for services (agreed 2026-12-04). spec-component's draft already writes `from-solution` with a `requirements` list, and this skill follows that.

## Still needs a decision

- **The policy half of a split item.** The rule rates one level per item. When an item has a mechanism half (to a specialist) and a policy half (to the reviewer), v0 gives one item one level and one route, and leaves it to reviewer leverage to reflect the policy half. For a specialist the profile marks as deciding alone this is settled (2026-12-09, narrowed 2026-12-28): it decides everything in its area, which for security includes who may see or do what, and what is always the reviewer's stays theirs, handed back when they haven't decided it. Anything about security is only ever the security specialist's or the reviewer's. For the others, if you'd rather the writing skill split such items into two, that's a change for the planner and spec-component, not this skill.
- **Code.** Where the provenance record for code lives isn't decided; nothing in v0 handles code.
