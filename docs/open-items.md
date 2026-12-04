# Open items in v0

What v0 picked where the design left something open, and what still needs Clara. Written 2026-12-04. Each default is easy to change.

## Defaults picked (say if any is wrong)

1. **Where ratings are written:** `review/attention.json` in the folder under review, its own file rather than `level` in presentation.yaml, as the design proposed. JSON so the scripts need no YAML library. Recommendation: keep it. Changing to YAML later costs one dependency.

2. **How a specialist records a decision:** a provenance origin `specialist`, with the specialist's name, a one-line decision and the date. The rater then judges it like any decision: `yes` if the item goes no further, `partly` otherwise. Recommendation: keep it. It's what the design guessed at.

3. **How a specialist says "can't decide":** it records nothing. The item stays routed to the specialist and stays Review for the reviewer, so it reaches the reviewer anyway. Recommendation: add a one-line `cant-decide` record only if the page needs to show "the specialist looked and couldn't decide" separately from "the specialist hasn't looked yet". I'd wait and see.

4. **Miss entries in the calibration log:** the design names them but gives no fields. Picked: `level` (maybe or skip), `source` (acceptance, finding or bug) and `what` (one line). Recommendation: keep it.

5. **Specialist on an already-decided item:** an item in a specialist's area keeps its route to the specialist even when the reviewer decided it (step 1, Skip for the reviewer). The profile says those areas go to the specialist "always". Recommendation: keep it; tell me if a decision of yours should stop the specialist seeing it.

6. **Reason checks:** reasons longer than 200 characters, on more than one line, or reading like a Given/When/Then case are refused by the scripts. It's a guard, not proof that no case text leaks.

## Settled since the design was written

- The skill's name is `attention-rater`, in its own repo.
- spec-component's provenance record is `review/provenance.yaml` at the package root, keyed by export name for libraries and entity or operation path for services (agreed 2026-12-04). spec-component's draft already writes `from-solution` with a `requirements` list, and this skill follows that.

## Still needs a decision

- **The policy half of a split item.** The rule rates one level per item. When an item has a mechanism half (to a specialist) and a policy half (to the reviewer), v0 gives one item one level and one route, and leaves it to reviewer leverage to reflect the policy half. If you'd rather the writing skill split such items into two, that's a change for the planner and spec-component, not this skill.
- **Code.** Where the provenance record for code lives isn't decided; nothing in v0 handles code.
